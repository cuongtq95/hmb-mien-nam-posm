import React, { useEffect, useRef, useState, useCallback } from 'react';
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
  formatDateVN,
  formatGpsLine,
  formatTimeVN,
} from '../utils/timemark';
import { sanitizePhone } from '../utils/format';

interface CameraCaptureProps {
  dealer: Dealer;
  tdvName: string;
  tdvPhone: string;
  period: string;
  generalNote: string;
  existingPhotos: CapturedPhoto[];
  maxPhotos?: number;
  onCapturePhoto: (photo: CapturedPhoto) => void;
  onBack: () => void;
  onFinishToReview: () => void;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.84;

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  dealer,
  tdvName,
  tdvPhone,
  period,
  generalNote,
  existingPhotos,
  maxPhotos = 3,
  onCapturePhoto,
  onBack,
  onFinishToReview,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const geoWatchIdRef = useRef<number | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isStreamReady, setIsStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);

  // Instant post-capture confirmation state (keeps camera stream warm in background)
  const [pendingPhoto, setPendingPhoto] = useState<CapturedPhoto | null>(null);

  // Live clock & background GPS for Timemark
  const [now, setNow] = useState<Date>(() => new Date());
  const [gps, setGps] = useState<GpsCoords | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'locating' | 'ready' | 'denied' | 'unavailable'>(
    'locating'
  );

  const currentIndex = Math.min(existingPhotos.length + 1, maxPhotos);
  const latestPhoto =
    existingPhotos.length > 0 ? existingPhotos[existingPhotos.length - 1] : null;
  const totalIfConfirmed = existingPhotos.length + (pendingPhoto ? 1 : 0);
  const canTakeMoreAfterPending = totalIfConfirmed < maxPhotos;

  // Lock body scroll while full-screen camera is open (prevents iOS Safari bounce/bar jump)
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    const prevOverscroll = document.documentElement.style.overscrollBehavior;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overscrollBehavior = 'none';
    return () => {
      document.body.style.overflow = prevOverflow;
      document.documentElement.style.overscrollBehavior = prevOverscroll;
    };
  }, []);

  // Tick live clock every second for Timemark preview
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Background geolocation watcher (never blocks camera capture)
  const requestGps = useCallback(() => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsStatus('unavailable');
      return;
    }

    if (geoWatchIdRef.current !== null) {
      navigator.geolocation.clearWatch(geoWatchIdRef.current);
      geoWatchIdRef.current = null;
    }

    setGpsStatus('locating');
    geoWatchIdRef.current = navigator.geolocation.watchPosition(
      (position) => {
        setGps({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracy: position.coords.accuracy,
        });
        setGpsStatus('ready');
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
        } else {
          setGpsStatus('unavailable');
        }
      },
      {
        enableHighAccuracy: true,
        timeout: 12000,
        maximumAge: 30000,
      }
    );
  }, []);

  useEffect(() => {
    requestGps();
    return () => {
      if (geoWatchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(geoWatchIdRef.current);
      }
    };
  }, [requestGps]);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setIsStreamReady(false);
  }, []);

  const startCamera = useCallback(async () => {
    stopStream();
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
          width: { ideal: 1920 },
          height: { ideal: 1080 },
        },
        audio: false,
      });

      streamRef.current = stream;

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setIsStreamReady(true);
      }

      if (navigator.mediaDevices.enumerateDevices) {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const videoInputs = devices.filter((d) => d.kind === 'videoinput');
        setHasMultipleCameras(videoInputs.length > 1);
      }
    } catch (err) {
      const errorName = err instanceof DOMException ? err.name : '';
      if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
        setCameraError('Không tìm thấy camera trên thiết bị.');
      } else if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
        setCameraError(
          'Chưa được cấp quyền truy cập camera. Vui lòng bật quyền camera trong cài đặt trình duyệt.'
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
    if (!video || !canvas || !isStreamReady || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    const srcW = video.videoWidth;
    const srcH = video.videoHeight;
    const scale = Math.min(1, MAX_DIMENSION / Math.max(srcW, srcH));
    const targetW = Math.round(srcW * scale);
    const targetH = Math.round(srcH * scale);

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
    ctx.drawImage(video, 0, 0, targetW, targetH);
    ctx.restore();

    const capturedDate = new Date();
    drawTimemarkOnCanvas(ctx, targetW, targetH, {
      dealer,
      tdvName,
      tdvPhone,
      period,
      note: generalNote,
      photoIndex: currentIndex,
      maxPhotos,
      capturedAt: capturedDate,
      gps,
      gpsStatus,
    });

    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);

    setIsFlashing(true);
    window.setTimeout(() => setIsFlashing(false), 140);

    const captured: CapturedPhoto = {
      id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      capturedAt: capturedDate.toISOString(),
      note: '',
      width: targetW,
      height: targetH,
      gps: gps ?? null,
    };

    // Open full-screen confirmation immediately so user can verify photo + Timemark
    setPendingPhoto(captured);
  };

  const handleRetakePending = () => {
    setPendingPhoto(null);
  };

  const handleKeepAndTakeMore = () => {
    if (!pendingPhoto) return;
    onCapturePhoto(pendingPhoto);
    setPendingPhoto(null);
  };

  const handleConfirmAndReview = () => {
    if (pendingPhoto) {
      onCapturePhoto(pendingPhoto);
      setPendingPhoto(null);
    }
    stopStream();
    onFinishToReview();
  };

  const handleToggleCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const cleanAddress = dealer.address?.trim() || `${dealer.district}, ${dealer.province}`;

  return (
    <main className="fixed inset-0 z-50 h-dvh w-screen bg-black text-white flex flex-col landscape:flex-row overflow-hidden select-none">
      {/* Live Camera Viewfinder Area (kept mounted so retake/capture-more is instant) */}
      <div
        className="relative flex-1 min-h-0 min-w-0 bg-black flex items-center justify-center overflow-hidden"
        aria-label="Khung ngắm camera"
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            facingMode === 'user' ? '-scale-x-100' : ''
          } ${isStreamReady ? 'opacity-100' : 'opacity-0'}`}
        />

        {/* Shutter Flash Overlay */}
        {isFlashing && <div className="absolute inset-0 bg-white/75 pointer-events-none z-30" />}

        {/* Top Control Bar with clean gradient scrim */}
        <div className="absolute top-0 left-0 right-0 z-20 bg-gradient-to-b from-black/75 via-black/35 to-transparent px-3 pt-[max(0.65rem,env(safe-area-inset-top))] pb-6 pointer-events-none">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                stopStream();
                onBack();
              }}
              className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-full bg-black/55 hover:bg-black/80 border border-white/20 text-white text-xs sm:text-sm font-semibold backdrop-blur-md transition-colors shrink-0"
            >
              <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Quay lại</span>
            </button>

            <div className="pointer-events-auto flex items-center gap-1.5 min-w-0">
              <span className="px-3 py-1.5 rounded-full bg-black/55 border border-white/20 backdrop-blur-md text-xs font-bold text-white tabular-nums whitespace-nowrap">
                Ảnh {currentIndex}/{maxPhotos}
              </span>

              <button
                type="button"
                onClick={requestGps}
                title="Cập nhật tọa độ GPS"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-full bg-black/55 hover:bg-black/75 border border-white/20 backdrop-blur-md text-[11px] font-semibold whitespace-nowrap transition-colors"
              >
                <span
                  className={`w-2 h-2 rounded-full shrink-0 ${
                    gpsStatus === 'ready'
                      ? 'bg-[#22C55E]'
                      : gpsStatus === 'locating'
                      ? 'bg-[#FBBF24] animate-pulse'
                      : 'bg-[#94A3B8]'
                  }`}
                />
                <span className="text-white/90">
                  {gpsStatus === 'ready'
                    ? 'GPS'
                    : gpsStatus === 'locating'
                    ? 'Định vị...'
                    : 'Không GPS'}
                </span>
              </button>
            </div>

            <div className="w-[38px] flex justify-end shrink-0">
              {hasMultipleCameras && isStreamReady && (
                <button
                  type="button"
                  onClick={handleToggleCamera}
                  aria-label="Đổi camera trước/sau"
                  title="Đổi camera"
                  className="pointer-events-auto inline-flex items-center justify-center w-[38px] h-[38px] rounded-full bg-black/55 hover:bg-black/80 border border-white/20 text-white backdrop-blur-md transition-colors"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>

          {isStreamReady && !cameraError && (
            <p className="mt-2 text-center text-[11px] sm:text-xs text-white/85 drop-shadow-xs truncate px-2">
              Chụp rõ kệ trưng bày POSM và bảng hiệu cửa hàng · Có thể xoay ngang
            </p>
          )}
        </div>

        {/* Framing guide corners */}
        {isStreamReady && !cameraError && (
          <div className="pointer-events-none absolute top-[84px] bottom-[122px] left-5 right-5 sm:left-10 sm:right-10 landscape:top-[68px] landscape:bottom-[104px] rounded-xl">
            <span className="absolute top-0 left-0 w-5 h-5 border-t-2 border-l-2 border-white/70 rounded-tl-lg" />
            <span className="absolute top-0 right-0 w-5 h-5 border-t-2 border-r-2 border-white/70 rounded-tr-lg" />
            <span className="absolute bottom-0 left-0 w-5 h-5 border-b-2 border-l-2 border-white/70 rounded-bl-lg" />
            <span className="absolute bottom-0 right-0 w-5 h-5 border-b-2 border-r-2 border-white/70 rounded-br-lg" />
          </div>
        )}

        {/* Live Compact Timemark Preview Overlay (Bottom-Left) */}
        {!cameraError && (
          <div
            aria-label="Xem trước Timemark"
            className="pointer-events-none absolute left-3 bottom-3 z-20 max-w-[min(92%,360px)] rounded-xl overflow-hidden bg-[#0E0C0C]/75 border border-white/15 backdrop-blur-md shadow-lg"
          >
            <div className="flex">
              <div className="w-1 bg-[#C8161D] shrink-0" />
              <div className="px-2.5 py-2 space-y-0.5 min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[12px] font-extrabold text-white tracking-tight tabular-nums whitespace-nowrap">
                    {formatTimeVN(now)} · {formatDateVN(now)}
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-[#C8161D] text-[9px] font-bold text-white whitespace-nowrap shrink-0">
                    HMB POSM · {currentIndex}/{maxPhotos}
                  </span>
                </div>

                <p className="text-[11px] font-bold text-white leading-tight truncate">
                  {dealer.code} · {dealer.name}
                </p>

                <p className="text-[10px] text-white/85 leading-tight truncate">{cleanAddress}</p>

                <p className="text-[10px] text-white/85 leading-tight truncate tabular-nums">
                  TDV: {tdvName.trim()} · {sanitizePhone(tdvPhone)} · {period}
                </p>

                <p
                  className={`text-[10px] leading-tight truncate tabular-nums flex items-center gap-1 ${
                    gps ? 'text-[#FDE68A]' : 'text-white/70'
                  }`}
                >
                  <MapPin className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                  <span className="truncate">{formatGpsLine(gps, gpsStatus)}</span>
                </p>

                {generalNote.trim() && (
                  <p className="text-[10px] text-white/80 leading-tight truncate">
                    Ghi chú: {generalNote.trim()}
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Camera Error / No Hardware Alert (strictly camera-only, no gallery fallback) */}
        {cameraError && (
          <div className="absolute inset-0 flex items-center justify-center p-5 pt-16 z-10">
            <div className="max-w-xs sm:max-w-sm w-full rounded-2xl bg-[#261C12]/95 border border-[#F59E0B]/50 p-4 sm:p-5 text-center space-y-2.5 shadow-2xl">
              <div className="w-10 h-10 rounded-full bg-[#F59E0B]/20 text-[#FBBF24] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-5 h-5" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#FEF3C7] leading-relaxed">{cameraError}</p>
              <p className="text-xs text-[#FDE68A]/80 leading-relaxed">
                Hệ thống nghiệm thu POSM yêu cầu chụp trực tiếp từ camera tại cửa hàng.
              </p>
              <div className="pt-1 flex items-center justify-center">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#1F1A1A] text-xs sm:text-sm font-bold transition-colors"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden canvas for high-res Timemark JPEG rendering */}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Live Camera Control Rail: Bottom deck in portrait, Right rail in landscape */}
      <div className="bg-[#181515] border-t landscape:border-t-0 landscape:border-l border-white/10 px-4 pt-3.5 pb-[max(1.25rem,env(safe-area-inset-bottom))] landscape:py-4 landscape:px-2.5 landscape:pr-[max(0.75rem,env(safe-area-inset-right))] landscape:w-[124px] grid grid-cols-3 landscape:grid-cols-1 landscape:grid-rows-3 items-center shrink-0">
        {/* Slot 1: Stacked Thumbnail Preview */}
        <div className="flex items-center justify-start landscape:justify-center">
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
                alt="Ảnh vừa chụp"
                className="w-full h-full object-cover"
              />
              <span className="absolute -top-0.5 -right-0.5 min-w-[20px] h-[20px] px-1 rounded-bl-lg bg-[#C8161D] text-white text-[10px] font-extrabold flex items-center justify-center tabular-nums">
                {existingPhotos.length}/{maxPhotos}
              </span>
            </button>
          ) : (
            <span className="text-[11px] font-semibold text-white/55 tabular-nums pl-1 landscape:pl-0">
              0/{maxPhotos} ảnh
            </span>
          )}
        </div>

        {/* Slot 2: Centered Shutter Button */}
        <div className="flex items-center justify-center">
          <button
            type="button"
            onClick={handleTakePhoto}
            disabled={!isStreamReady || existingPhotos.length >= maxPhotos}
            aria-label="Chụp"
            className={`group flex flex-col items-center gap-1 transition-transform active:scale-95 ${
              !isStreamReady || existingPhotos.length >= maxPhotos
                ? 'opacity-40 cursor-not-allowed'
                : 'cursor-pointer'
            }`}
          >
            <span className="w-[66px] h-[66px] rounded-full border-[3.5px] border-white p-1 flex items-center justify-center shadow-md">
              <span className="w-full h-full rounded-full bg-white group-hover:bg-[#FCE8E9] group-active:scale-90 transition-all" />
            </span>
            <span className="text-[11px] font-bold text-white tracking-wide">Chụp</span>
          </button>
        </div>

        {/* Slot 3: Finish / Continue to Review */}
        <div className="flex items-center justify-end landscape:justify-center">
          {existingPhotos.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                stopStream();
                onFinishToReview();
              }}
              className="inline-flex items-center justify-center gap-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-xs font-bold shadow-sm transition-colors whitespace-nowrap max-w-full"
            >
              <Check className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Xong ({existingPhotos.length})</span>
            </button>
          ) : (
            <span className="text-[10px] text-white/45 text-right landscape:text-center leading-tight">
              Timemark
              <br />
              tự động
            </span>
          )}
        </div>
      </div>

      {/* FULL-SCREEN POST-CAPTURE CONFIRMATION OVERLAY */}
      {pendingPhoto && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận ảnh vừa chụp"
          className="fixed inset-0 z-[60] h-dvh w-screen bg-black text-white flex flex-col overflow-hidden"
        >
          {/* Compact Top Header */}
          <div className="shrink-0 bg-[#141212] border-b border-white/10 px-4 pt-[max(0.65rem,env(safe-area-inset-top))] pb-2.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <span className="px-2.5 py-1 rounded-full bg-[#C8161D] text-white text-xs font-bold tabular-nums shrink-0">
                Ảnh {totalIfConfirmed}/{maxPhotos}
              </span>
              <span className="text-xs sm:text-sm font-bold text-white truncate">
                Kiểm tra ảnh vừa chụp
              </span>
            </div>
            <span className="text-[11px] font-semibold text-[#86EFAC] bg-[#14532D]/60 border border-[#22C55E]/30 px-2.5 py-1 rounded-full whitespace-nowrap shrink-0">
              Đã gắn Timemark
            </span>
          </div>

          {/* Full Uncropped Photo Preview (100% visible including Timemark) */}
          <div className="flex-1 min-h-0 bg-black flex items-center justify-center p-2 sm:p-4 overflow-hidden">
            <img
              src={pendingPhoto.dataUrl}
              alt={`Xem lại ảnh ${totalIfConfirmed}`}
              className="max-w-full max-h-full w-auto h-auto object-contain rounded-lg shadow-2xl"
            />
          </div>

          {/* Crystal-Clear Bottom Confirmation Bar: 2-row thumb-friendly on portrait, single row on landscape/desktop */}
          <div className="shrink-0 bg-[#181515] border-t border-white/12 px-3.5 sm:px-5 pt-3 pb-[max(1.15rem,env(safe-area-inset-bottom))]">
            <div className="max-w-2xl mx-auto flex flex-col landscape:flex-row sm:flex-row items-stretch landscape:items-center sm:items-center gap-2.5">
              {/* Primary Confirm CTA (top on mobile portrait, right on landscape/desktop) */}
              <button
                type="button"
                onClick={handleConfirmAndReview}
                className="order-1 landscape:order-3 sm:order-3 landscape:flex-1 sm:flex-1 min-h-[50px] landscape:min-h-[44px] px-4 py-2.5 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-sm font-extrabold inline-flex items-center justify-center gap-2 shadow-md transition-colors active:scale-[0.98]"
              >
                <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>Xác nhận &amp; Tiếp tục ({totalIfConfirmed} ảnh)</span>
              </button>

              {/* Secondary actions: Retake & Take More */}
              <div
                className={`order-2 landscape:order-1 sm:order-1 grid gap-2.5 landscape:flex sm:flex landscape:items-center sm:items-center ${
                  canTakeMoreAfterPending ? 'grid-cols-2' : 'grid-cols-1'
                }`}
              >
                <button
                  type="button"
                  onClick={handleRetakePending}
                  className="min-h-[46px] landscape:min-h-[44px] px-3 sm:px-4 py-2.5 rounded-xl bg-[#2A2525] hover:bg-[#3A3333] border border-white/15 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
                >
                  <RotateCcw className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Chụp lại</span>
                </button>

                {canTakeMoreAfterPending && (
                  <button
                    type="button"
                    onClick={handleKeepAndTakeMore}
                    className="min-h-[46px] landscape:min-h-[44px] px-3 sm:px-4 py-2.5 rounded-xl bg-white/12 hover:bg-white/20 border border-white/25 text-white text-xs sm:text-sm font-bold inline-flex items-center justify-center gap-1.5 transition-colors active:scale-[0.98] whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4 shrink-0" aria-hidden="true" />
                    <span>Chụp thêm ({totalIfConfirmed + 1}/{maxPhotos})</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
};
