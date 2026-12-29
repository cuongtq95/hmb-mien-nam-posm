import { makeThumbnail } from '../utils/thumbnail';
import React, { useLayoutEffect, useEffect, useRef, useState, useCallback } from 'react';
import {
  ArrowLeft,
  AlertTriangle,
  RefreshCw,
  SwitchCamera,
  Check,
  MapPin,
  RotateCcw,
  Plus,
} from 'lucide-react';
import { CapturedPhoto, Dealer, GpsCoords } from '../types/posm';
import {
  drawTimemarkOnCanvas,
  usableFix,
  formatGpsLine,

} from '../utils/timemark';
import { resolvePhotoAddress } from '../services/posmApi';
import { formatDateVN, formatTimeVN, capturePeriod, sanitizePhone } from '../utils/format';

interface CameraCaptureProps {
  dealer: Dealer;
  tdvName: string;
  tdvPhone: string;
  program: string;
  generalNote: string;
  existingPhotos: CapturedPhoto[];
  maxPhotos?: number;
  onCapturePhoto: (photo: CapturedPhoto) => void;
  onAddress: (photo: CapturedPhoto) => void;
  onRetake: (id: string) => void;
  draftError: string;
  onBack: () => void;
  onFinishToReview: () => void;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;

function readViewportState() {
  if (typeof window === 'undefined') {
    return { width: 390, height: 844, isLandscape: false };
  }
  const vv = window.visualViewport;
  const width = Math.round(vv ? vv.width : window.innerWidth);
  const height = Math.round(vv ? vv.height : window.innerHeight);
  return {
    width,
    height,
    isLandscape: width > height,
  };
}

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  dealer,
  tdvName,
  tdvPhone,
  program,
  generalNote,
  existingPhotos: photos,
  maxPhotos = 3,
  onCapturePhoto,
  onAddress,
  onRetake,
  draftError,
  onBack,
  onFinishToReview,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [locatingAddress,setLocatingAddress]=useState('')
  const addressJobs = useRef(new Map<string, AbortController>());
  useLayoutEffect(() => {
    const jobs = addressJobs.current;
    return () => {
      jobs.forEach(job => job.abort());
      jobs.clear();
    };
  }, []);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const cameraReqIdRef = useRef<number>(0);

  const [viewport, setViewport] = useState(readViewportState);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isStreamReady, setIsStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);

  // Instant post-capture confirmation state inside the same stage (zero layout jump)
  const [pendingId, setPendingId] = useState('');
  const pendingPhoto = photos.find(p => p.id === pendingId);
  const existingPhotos = pendingPhoto ? photos.slice(0, -1) : photos;

  // Live clock and device location
  const [now, setNow] = useState<Date>(() => new Date());
  const [gps, setGps] = useState<GpsCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'locating' | 'ready' | 'denied' | 'unavailable'>(
    'locating'
  );

  const isLandscape = viewport.isLandscape;
  const currentIndex = Math.min(existingPhotos.length + 1, maxPhotos);
  const latestPhoto =
    existingPhotos.length > 0 ? existingPhotos[existingPhotos.length - 1] : null;
  const totalIfConfirmed = existingPhotos.length + (pendingPhoto ? 1 : 0);
  const canTakeMoreAfterPending = totalIfConfirmed < maxPhotos;

  // Lock page scroll & track visualViewport accurately across mobile orientation changes
  useLayoutEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyPosition = body.style.position;
    const prevBodyInset = body.style.inset;
    const prevBodyWidth = body.style.width;
    const prevBodyHeight = body.style.height;

    window.scrollTo(0, 0);
    html.style.overflow = 'hidden';
    body.style.overflow = 'hidden';
    body.style.position = 'fixed';
    body.style.inset = '0';
    body.style.width = '100%';
    body.style.height = '100%';

    let settleTimer: number | null = null;
    const syncViewport = () => {
      setViewport(readViewportState());
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(() => {
        setViewport(readViewportState());
      }, 180);
    };

    syncViewport();
    window.addEventListener('resize', syncViewport);
    window.addEventListener('orientationchange', syncViewport);
    window.visualViewport?.addEventListener('resize', syncViewport);

    return () => {
      if (settleTimer !== null) window.clearTimeout(settleTimer);
      window.removeEventListener('resize', syncViewport);
      window.removeEventListener('orientationchange', syncViewport);
      window.visualViewport?.removeEventListener('resize', syncViewport);

      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.position = prevBodyPosition;
      body.style.inset = prevBodyInset;
      body.style.width = prevBodyWidth;
      body.style.height = prevBodyHeight;
    };
  }, []);

  // Tick live clock every second for Timemark preview
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const [started, setStarted] = useState(() => performance.now());
  const [indoorAllowed, setIndoorAllowed] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setIndoorAllowed(true), 5000);
    return () => window.clearTimeout(timer);
  }, [started]);

  const [gpsAttempt, setGpsAttempt] = useState(0);

  const requestGps = () => {
    setGps(null);
    setGpsStatus('locating');
    setIndoorAllowed(false);
    setStarted(performance.now());
    setGpsAttempt(n => n + 1);
  };

  useEffect(() => {
    if (!isStreamReady) return;
    if (!navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }
    let active = true;
    let timer: number;
    function locate() {
      navigator.geolocation.getCurrentPosition(({ coords, timestamp }) => {
        if (!active) return;
        const { latitude, longitude, accuracy } = coords;
        const received = Date.now();
        // Clamp future device times to receipt time, preserving the age of stale fixes.
        const sample = Math.floor(timestamp);
        const fix = { latitude, longitude, accuracy,
          timestamp: Number.isFinite(sample) ? Math.min(sample, received) : 0 };
        setGps(fix);
        setGpsStatus(usableFix(fix, Date.now()) ? 'ready' : 'locating');
        timer = window.setTimeout(locate, 4000);
      }, error => {
        if (!active) return;
        setGps(null);
        setGpsStatus(error.code === 1 ? 'denied' : 'unavailable');
        if (error.code !== 1) timer = window.setTimeout(locate, 3000);
      }, { enableHighAccuracy: true, maximumAge: 0, timeout: 10000 });
    }
    locate();
    return () => { active = false; window.clearTimeout(timer); };
  }, [gpsAttempt, isStreamReady]);

  const indoor = !!gps && gps.accuracy > 50;
  const elapsed = () => Math.floor(performance.now() - started);
  const gpsReady = usableFix(gps && { ...gps, waitedMs: indoorAllowed ? elapsed() : 0 }, Date.now());
  const shutterLabel=gpsReady?'Chụp':gps&&indoor&&gps.accuracy<=150&&!indoorAllowed
    ? 'Đợi '+Math.max(1,Math.ceil((5000-elapsed())/1000))+'s…':'Đợi GPS…'
  const hint = gpsReady ? indoor
    ? `GPS ±${Math.ceil(gps!.accuracy)} m · Chụp rõ bảng hiệu để đối chiếu`
    : 'Chụp rõ kệ POSM và bảng hiệu cửa hàng'
    : gpsStatus === 'denied' ? 'Cho phép vị trí chính xác cho trang này, rồi nhấn nút định vị để thử lại'
    : gpsStatus === 'unavailable' ? 'Bật định vị và nhấn GPS để thử lại'
    : gps && gps.accuracy > 150 ? `Sai số ±${Math.ceil(gps.accuracy)} m. Cần ≤ 150 m để chụp`
    : gps && Date.now() - gps.timestamp > 10000 ? 'Vị trí đã cũ. Nhấn GPS để lấy lại vị trí.'
    : indoor && !indoorAllowed ? `GPS ±${Math.ceil(gps!.accuracy)} m · Đợi thêm ${Math.max(1, Math.ceil((5000 - elapsed()) / 1000))} giây`
    : 'Đang lấy vị trí mới để mở nút chụp…';

  const stopStream = useCallback(() => {
    cameraReqIdRef.current += 1;
    if (videoRef.current) videoRef.current.srcObject = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsStreamReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    if (videoRef.current) videoRef.current.srcObject = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    const reqId = ++cameraReqIdRef.current;
    setIsStreamReady(false);
    setCameraError(null);

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError(
        'Trình duyệt hiện tại không hỗ trợ truy cập camera trực tiếp hoặc chưa chạy trên HTTPS.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1600 },
          height: { ideal: 1200 },
        },
        audio: false,
      });

      // Discard stream cleanly if component unmounted or a newer camera request started
      if (reqId !== cameraReqIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      streamRef.current = stream;

      stream.getTracks().forEach(track => track.onended = () => {
        if (reqId !== cameraReqIdRef.current) return;
        stopStream();
        setCameraError('Camera bị gián đoạn. Nhấn Thử lại để mở lại camera.');
      });
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        let timeout: number | undefined;
        try {
          await Promise.race([
            videoRef.current.play(),
            new Promise<never>((_, reject) => {
              timeout = window.setTimeout(() => reject(new DOMException('Camera timeout', 'AbortError')), 12000);
            }),
          ]);
        } finally {
          window.clearTimeout(timeout);
        }
      }

      if (reqId !== cameraReqIdRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }

      setCameraError(null);
      setGps(null);
      setGpsStatus('locating');
      setIndoorAllowed(false);
      setStarted(performance.now());
      setIsStreamReady(true);

      if (navigator.mediaDevices.enumerateDevices) {
        // Some mobile browsers allow capture while restricting device discovery.
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (reqId === cameraReqIdRef.current) {
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          setHasMultipleCameras(videoInputs.length > 1);
        }
      }
    } catch (err) {
      if (reqId !== cameraReqIdRef.current) return;
      const errorName = err instanceof DOMException ? err.name : '';
      stopStream();
      if (errorName === 'AbortError') {
        setCameraError('Camera bị gián đoạn. Nhấn Thử lại để mở lại camera.');
        return;
      }
      if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
        setCameraError('Không tìm thấy camera trên thiết bị.');
      } else if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError' || errorName === 'SecurityError') {
        setCameraError(
          'Chưa được cấp quyền camera. Cho phép trang này dùng camera trong cài đặt trình duyệt, rồi nhấn Thử lại.'
        );
      } else if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
        setCameraError(
          'Camera đang được sử dụng bởi ứng dụng khác. Hãy đóng ứng dụng đó rồi thử lại.'
        );
      } else {
        setCameraError('Không thể khởi động camera trên thiết bị này.');
      }
    }
  }, [facingMode, stopStream]);

  useEffect(() => {
    startCamera();
    return () => stopStream();
  }, [startCamera, stopStream]);

  const handleTakePhoto = () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    const stage = stageRef.current;
    if (!video || !canvas || !isStreamReady || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    const capturedDate = new Date();
    const position = gps && { ...gps, waitedMs: elapsed() };
    if (pendingPhoto || photos.length >= maxPhotos || !gpsReady || !usableFix(position, capturedDate.getTime())) return;
    const srcW = video.videoWidth;
    const srcH = video.videoHeight;

    // Match the exact visible object-cover crop of the viewfinder stage so there is zero zoom jump
    const stageW = stage && stage.clientWidth > 0 ? stage.clientWidth : srcW;
    const stageH = stage && stage.clientHeight > 0 ? stage.clientHeight : srcH;
    const stageAspect = stageW / stageH;
    const videoAspect = srcW / srcH;

    let sx = 0;
    let sy = 0;
    let sw = srcW;
    let sh = srcH;

    if (videoAspect > stageAspect) {
      sw = srcH * stageAspect;
      sx = (srcW - sw) / 2;
    } else if (videoAspect < stageAspect) {
      sh = srcW / stageAspect;
      sy = (srcH - sh) / 2;
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(sw, sh));
    const targetW = Math.max(1, Math.round(sw * scale));
    const targetH = Math.max(1, Math.round(sh * scale));

    canvas.width = targetW;
    canvas.height = targetH;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror front camera frame before stamping Timemark so text stays readable
    ctx.save();
    if (facingMode === 'user') {
      ctx.translate(targetW, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, targetW, targetH);
    ctx.restore();

    // The original frame belongs only to this shot, including after a second shutter press.
    const raw = document.createElement('canvas');
    raw.width = targetW;
    raw.height = targetH;
    const rawCtx = raw.getContext('2d');
    if (rawCtx) rawCtx.drawImage(canvas, 0, 0);
    const id = crypto.randomUUID();
    const stamp = (output: HTMLCanvasElement, address: string): CapturedPhoto => {
      drawTimemarkOnCanvas(output.getContext('2d')!, targetW, targetH, {
        dealer, tdvName, tdvPhone, program, period: capturePeriod(capturedDate),
        note: generalNote, photoIndex: currentIndex, maxPhotos, capturedAt: capturedDate,
        gps: position, address,
      });
      return { id, address, gps: position, capturedAt: capturedDate.toISOString(), note: '',
        width: targetW, height: targetH, thumb: makeThumbnail(output),
        dataUrl: output.toDataURL('image/jpeg', JPEG_QUALITY) };
    };
    const shot = stamp(canvas, '');
    onCapturePhoto(shot);
    setPendingId(id);
    if (rawCtx && navigator.onLine) {
      const controller = new AbortController();
      addressJobs.current.set(id, controller);
      setLocatingAddress(id);
      const timeout = window.setTimeout(() => controller.abort(), 3000);
      resolvePhotoAddress(position, shot.capturedAt, controller.signal).then(address => {
        if (!controller.signal.aborted) onAddress(stamp(raw, address));
      }).catch(() => { /* The GPS-stamped copy is already usable. */ })
        .finally(() => { window.clearTimeout(timeout); addressJobs.current.delete(id); setLocatingAddress(prev=>prev===id?'':prev); });
    }
    setIsFlashing(true);
    window.setTimeout(() => setIsFlashing(false), 120);
  };

  const handleRetakePending = () => {
    if (pendingPhoto) {
      addressJobs.current.get(pendingPhoto.id)?.abort();
      onRetake(pendingPhoto.id);
    }
    setPendingId('');
  };

  const handleKeepAndTakeMore = () => setPendingId('');

  const handleConfirmAndReview = () => {
    stopStream();
    onFinishToReview();
  };

  const handleExitCamera = () => {
    stopStream();
    onBack();
  };

  const handleToggleCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  return (
    <main
      className={`fixed inset-0 z-50 w-full h-full bg-[#0E0C0C] text-white overflow-hidden select-none flex ${
        isLandscape ? 'flex-row' : 'flex-col'
      }`}
    >
      {/* ZONE 1: Dedicated Portrait Top Bar (hidden in Landscape to maximize vertical camera height) */}
      {!isLandscape && (
        <div key="portrait-top-bar" className="camera-top shrink-0 bg-[#141111] border-b border-white/10 px-3 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 flex items-center justify-between gap-2 z-20">
          <button
            type="button"
            onClick={handleExitCamera}
            aria-label="Quay lại"
            className="inline-flex items-center gap-1.5 min-h-[36px] px-3 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold transition-colors shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Quay lại</span>
          </button>

          <div className="flex items-center gap-1.5 min-w-0">
            <span className="px-2.5 py-1 rounded-full bg-[#C8161D] text-white text-xs font-bold tabular-nums whitespace-nowrap">
              Ảnh {pendingPhoto ? totalIfConfirmed : currentIndex}/{maxPhotos}
            </span>

            {pendingPhoto ? (
              <span className="px-2.5 py-1 rounded-full bg-[#14532D]/70 border border-[#22C55E]/30 text-[#86EFAC] text-[11px] font-semibold whitespace-nowrap">
                Đã gắn dấu
              </span>
            ) : (
              <button
                type="button"
                onClick={requestGps}
                aria-label="Cập nhật tọa độ GPS" title="Cập nhật tọa độ GPS"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold whitespace-nowrap transition-colors"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    gpsReady && !indoor
                      ? 'bg-[#22C55E]'
                      : indoor || gpsStatus === 'locating'
                      ? 'bg-[#FBBF24]'
                      : 'bg-[#94A3B8]'
                  }`}
                />
                <span className="text-white/90">
                  {gpsReady
                    ? 'GPS'
                    : gpsStatus === 'locating'
                    ? 'Định vị'
                    : 'Không GPS'}
                </span>
              </button>
            )}
          </div>

          <div className="w-[36px] flex justify-end shrink-0">
            {!pendingPhoto && hasMultipleCameras && isStreamReady && (
              <button
                type="button"
                onClick={handleToggleCamera}
                aria-label="Đổi camera trước/sau"
                title="Đổi camera"
                className="inline-flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ZONE 2: Unified Camera & Review Stage (NEVER unmounts <video> on rotate or capture) */}
      <div
        key="unified-camera-stage"
        ref={stageRef}
        className="relative flex-1 min-h-0 min-w-0 bg-black flex items-center justify-center overflow-hidden"
        aria-label="Khung ngắm camera"
      >
        {/* Live Camera Video */}
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className={`w-full h-full object-cover transition-opacity duration-150 ${
            facingMode === 'user' ? '-scale-x-100' : ''
          } ${isStreamReady && !pendingPhoto ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Frozen Captured Photo Preview inside the EXACT same stage (zero jump!) */}
        {pendingPhoto && (
          <img
            src={pendingPhoto.dataUrl}
            alt={`Xem lại ảnh ${totalIfConfirmed}`}
            className="absolute inset-0 w-full h-full object-contain bg-black z-20"
          />
        )}

        {pendingPhoto&&<p role="status" className="absolute top-2 inset-x-2 z-30 rounded-lg bg-black/80 py-1 text-xs text-center">
          {pendingPhoto.address?'Đã cập nhật địa chỉ Maps':locatingAddress===pendingPhoto.id?'Đang cập nhật địa chỉ Maps…':'Đã lưu tọa độ GPS'}
        </p>}
        {pendingPhoto && pendingPhoto.gps.accuracy > 50 && (
          <div className="absolute top-10 inset-x-2 z-30 rounded-xl bg-amber-300 text-stone-900 p-2 text-xs font-bold text-center">
            GPS ±{Math.ceil(pendingPhoto.gps.accuracy)} m · Cần đối chiếu bảng hiệu
          </div>
        )}
        {/* Shutter Flash */}
        {isFlashing && <div className="absolute inset-0 bg-white/70 pointer-events-none z-30" />}

        {/* Compact Top Hint Pill when shooting */}
        {isStreamReady && !cameraError && !pendingPhoto && (
          <div className="pointer-events-none absolute top-2.5 left-1/2 -translate-x-1/2 z-10 w-max px-3 py-1 rounded-full bg-black/55 border border-white/10 backdrop-blur-xs max-w-[92%]">
            <p className="text-[11px] text-white/90 font-medium text-center">
              <span className={indoor ? 'text-amber-300 font-bold' : ''}>{hint}</span>
            </p>
          </div>
        )}

        {/* Compact Live Timemark Preview (only while live shooting without error) */}
        {!cameraError && !pendingPhoto && (
          <div
            aria-label="Xem trước Timemark"
            className={`pointer-events-none absolute left-2.5 bottom-2.5 z-10 rounded-lg overflow-hidden bg-[#0E0C0C]/78 border border-white/15 backdrop-blur-sm shadow-md ${
              isLandscape ? 'max-w-[min(64%,300px)]' : 'max-w-[min(90%,320px)]'
            }`}
          >
            <div className="flex">
              <div className="w-[3px] bg-[#C8161D] shrink-0" />
              <div className="px-2 py-1.5 space-y-0.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-extrabold text-white tracking-tight tabular-nums whitespace-nowrap">
                    {formatTimeVN(now)} · {formatDateVN(now)}
                  </span>
                  <span className="px-1.5 py-[1px] rounded bg-[#C8161D] text-[8.5px] font-bold text-white whitespace-nowrap shrink-0">
                    POSM - HMB Miền Nam · {currentIndex}/{maxPhotos}
                  </span>
                </div>

                <p className="text-[10.5px] font-bold text-white leading-tight">{program}</p>
                <p className="text-[10.5px] font-bold text-white leading-tight truncate">
                  {dealer.code} · {dealer.name}
                </p>

                <p className="text-[9.5px] text-white/85 leading-tight truncate">Chụp ngay với GPS · Maps chạy ngầm</p>

                <p className="text-[9.5px] text-white/85 leading-tight truncate tabular-nums">
                  TDV: {dealer.repCode} {tdvName.trim()} · {sanitizePhone(tdvPhone)} · {capturePeriod(now)}
                </p>

                <p
                  className={`text-[9.5px] leading-tight truncate tabular-nums flex items-center gap-1 ${
                    gps ? 'text-[#FDE68A]' : 'text-white/70'
                  }`}
                >
                  <MapPin className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">
                    {gps && gpsReady ? formatGpsLine(gps) : 'Chờ GPS chính xác'}
                    {generalNote.trim() ? ` · ${generalNote.trim()}` : ''}
                  </span>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* Camera Error / No Hardware Alert */}
        {cameraError && !pendingPhoto && (
          <div className="absolute inset-0 flex items-center justify-center p-4 z-10">
            <div className="max-w-xs w-full rounded-2xl bg-[#261C12]/95 border border-[#F59E0B]/50 p-4 text-center space-y-2 shadow-2xl">
              <div className="w-9 h-9 rounded-full bg-[#F59E0B]/20 text-[#FBBF24] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-xs sm:text-sm font-semibold text-[#FEF3C7] leading-snug">
                {cameraError}
              </p>
              <p className="text-sm text-[#FDE68A] leading-snug text-balance">
                Vui lòng chụp ảnh trực tiếp tại cửa hàng.
              </p>
              <div className="pt-1 flex items-center justify-center">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#1F1A1A] text-xs font-bold transition-colors"
                >
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              </div>
            </div>
          </div>
        )}

        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* ZONE 3: Unified Control Deck - Fixed Bottom Deck in Portrait, Fixed Right Panel in Landscape */}
      {!isLandscape ? (
        /* ================= PORTRAIT BOTTOM DECK (Consistent Height for Shooting & Confirming) ================= */
        <div key="portrait-bottom-deck" className="shrink-0 bg-[#141111] border-t border-white/10 px-3.5 pt-3 pb-[max(1rem,env(safe-area-inset-bottom))] min-h-[124px] flex items-center z-20">
          {!pendingPhoto ? (
            <div className="w-full grid grid-cols-3 items-center">
              {/* Left: Stacked Thumbnail */}
              <div className="flex items-center justify-start">
                {latestPhoto ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopStream();
                      onFinishToReview();
                    }}
                    aria-label={`Xem ${existingPhotos.length} ảnh đã chụp`}
                    className="relative w-12 h-12 rounded-xl overflow-hidden border-2 border-white/80 hover:border-white transition-transform active:scale-95 shrink-0"
                  >
                    <img
                      src={latestPhoto.dataUrl}
                      alt="Ảnh đã chụp"
                      className="w-full h-full object-cover"
                    />
                    <span className="absolute -top-0.5 -right-0.5 min-w-[24px] h-[20px] px-1 rounded-bl-lg bg-[#C8161D] text-white text-xs font-extrabold flex items-center justify-center tabular-nums">
                      {existingPhotos.length}/{maxPhotos}
                    </span>
                  </button>
                ) : (
                  <span className="text-xs font-semibold text-white/55 tabular-nums">
                    0/{maxPhotos} ảnh
                  </span>
                )}
              </div>

              {/* Center: Shutter Button */}
              <div className="flex items-center justify-center">
                <button
                  type="button"
                  onClick={handleTakePhoto}
                  disabled={!gpsReady || !isStreamReady || existingPhotos.length >= maxPhotos}
                  aria-label="Chụp"
                  className={`group flex flex-col items-center gap-1 transition-transform active:scale-95 ${
                    !gpsReady || !isStreamReady || existingPhotos.length >= maxPhotos
                      ? 'opacity-40 cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <span className="w-[66px] h-[66px] rounded-full border-[3.5px] border-white p-1 flex items-center justify-center shadow-md">
                    <span className="w-full h-full rounded-full bg-white group-hover:bg-[#FCE8E9] group-active:scale-90 transition-all" />
                  </span>
                  <span className="text-[11px] font-bold text-white">{shutterLabel}</span>
                </button>
              </div>

              {/* Right: Finish existing photos or Timemark status */}
              <div className="flex items-center justify-end">
                {existingPhotos.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => {
                      stopStream();
                      onFinishToReview();
                    }}
                    className="inline-flex items-center justify-center gap-1 min-h-[42px] px-3.5 py-2 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-xs font-bold shadow-sm transition-colors whitespace-nowrap"
                  >
                    <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Gửi ({existingPhotos.length})</span>
                  </button>
                ) : (
                  <span className="text-xs text-white/75 text-right leading-tight">
                    Timemark
                    <br />
                    tự động
                  </span>
                )}
              </div>
            </div>
          ) : (
            /* Portrait Post-Capture Confirmation Controls (same bottom deck, zero stage resize!) */
            <div className="w-full space-y-2">
              <button
                type="button"
                onClick={handleConfirmAndReview}
                className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-md transition-colors active:scale-[0.98]"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Xác nhận &amp; Tiếp tục ({totalIfConfirmed} ảnh)</span>
              </button>

              <div
                className={`grid gap-2 ${
                  canTakeMoreAfterPending ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <button
                  type="button"
                  onClick={handleRetakePending}
                  className="min-h-[42px] px-3 py-2 rounded-xl bg-[#272222] hover:bg-[#352E2E] border border-white/15 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
                >
                  <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Chụp lại</span>
                </button>

                {canTakeMoreAfterPending && (
                  <button
                    type="button"
                    onClick={handleKeepAndTakeMore}
                    className="min-h-[42px] px-3 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98]"
                  >
                    <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>Chụp thêm ({totalIfConfirmed + 1}/{maxPhotos})</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* ================= LANDSCAPE RIGHT CONTROL PANEL (Consistent Width for Shooting & Confirming) ================= */
        <div key="landscape-right-panel" className="shrink-0 w-[calc(160px+max(0.75rem,env(safe-area-inset-right)))] overflow-y-auto bg-[#141111] border-l border-white/10 p-3 pr-[max(0.75rem,env(safe-area-inset-right))] flex flex-col justify-between gap-2 z-20">
          {/* Top info & navigation inside Right Panel */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={handleExitCamera}
                className="inline-flex items-center gap-1 min-h-[34px] px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                <ArrowLeft className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Quay lại</span>
              </button>

              {!pendingPhoto && hasMultipleCameras && isStreamReady && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  aria-label="Đổi camera trước/sau"
                  title="Đổi camera"
                  className="inline-flex items-center justify-center w-[34px] h-[34px] rounded-lg bg-white/10 hover:bg-white/20 border border-white/15 text-white transition-colors shrink-0"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg bg-white/5 border border-white/10">
              <span className="text-xs font-bold text-white tabular-nums">
                Ảnh {pendingPhoto ? totalIfConfirmed : currentIndex}/{maxPhotos}
              </span>
              {pendingPhoto ? (
                <span className="text-xs font-bold text-[#86EFAC]">Đã gắn dấu</span>
              ) : (
                <button
                  type="button"
                  onClick={requestGps}
                  aria-label="Cập nhật tọa độ GPS" title="Cập nhật tọa độ GPS"
                  className="inline-flex items-center gap-1 whitespace-nowrap text-xs font-semibold text-white/90"
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      gpsReady && !indoor
                        ? 'bg-[#22C55E]'
                        : indoor || gpsStatus === 'locating'
                        ? 'bg-[#FBBF24]'
                        : 'bg-[#94A3B8]'
                    }`}
                  />
                  <span>{gpsReady ? 'GPS' : 'Định vị'}</span>
                </button>
              )}
            </div>
          </div>

          {/* Center / Primary Action Area */}
          {!pendingPhoto ? (
            <>
              <div className="flex items-center justify-center my-auto">
                <button
                  type="button"
                  onClick={handleTakePhoto}
                  disabled={!gpsReady || !isStreamReady || existingPhotos.length >= maxPhotos}
                  aria-label="Chụp"
                  className={`group flex flex-col items-center gap-1 transition-transform active:scale-95 ${
                    !gpsReady || !isStreamReady || existingPhotos.length >= maxPhotos
                      ? 'opacity-40 cursor-not-allowed'
                      : 'cursor-pointer'
                  }`}
                >
                  <span className="w-[64px] h-[64px] rounded-full border-[3.5px] border-white p-1 flex items-center justify-center shadow-md">
                    <span className="w-full h-full rounded-full bg-white group-hover:bg-[#FCE8E9] group-active:scale-90 transition-all" />
                  </span>
                  <span className="text-[11px] font-bold text-white">{shutterLabel}</span>
                </button>
              </div>

              {/* Bottom of Right Panel: Thumbnail + Finish */}
              <div className="flex items-center justify-between gap-2">
                {latestPhoto ? (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        stopStream();
                        onFinishToReview();
                      }}
                      aria-label={`Xem ${existingPhotos.length} ảnh đã chụp`}
                      className="relative w-10 h-10 rounded-lg overflow-hidden border border-white/75 shrink-0"
                    >
                      <img
                        src={latestPhoto.dataUrl}
                        alt="Ảnh đã chụp"
                        className="w-full h-full object-cover"
                      />
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        stopStream();
                        onFinishToReview();
                      }}
                      className="flex-1 min-h-[40px] px-2.5 py-1.5 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-xs font-bold inline-flex items-center justify-center gap-1 shadow-sm transition-colors"
                    >
                      <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                      <span>Gửi ({existingPhotos.length})</span>
                    </button>
                  </>
                ) : (
                  <p className="w-full text-center text-xs text-white/75">
                    Tự động gắn Timemark
                  </p>
                )}
              </div>
            </>
          ) : (
            /* Landscape Post-Capture Confirmation Stack right under the user's right thumb! */
            <div className="my-auto space-y-2">
              <button
                type="button"
                onClick={handleConfirmAndReview}
                className="w-full min-h-[46px] px-2.5 py-2 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-xs font-extrabold inline-flex items-center justify-center gap-1.5 shadow-md transition-colors active:scale-[0.98] whitespace-nowrap"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Xác nhận ({totalIfConfirmed})</span>
              </button>

              {canTakeMoreAfterPending && (
                <button
                  type="button"
                  onClick={handleKeepAndTakeMore}
                  className="w-full min-h-[42px] px-2.5 py-2 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
                >
                  <Plus className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>Chụp thêm ({totalIfConfirmed + 1}/{maxPhotos})</span>
                </button>
              )}

              <button
                type="button"
                onClick={handleRetakePending}
                className="w-full min-h-[40px] px-2.5 py-2 rounded-xl bg-[#272222] hover:bg-[#352E2E] border border-white/15 text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Chụp lại</span>
              </button>
            </div>
          )}
        </div>
      )}
      {draftError && <p role="alert" className="absolute top-16 inset-x-4 z-50 rounded-xl p-2 bg-red-800 text-white text-xs">{draftError}</p>}
    </main>
  );
};
