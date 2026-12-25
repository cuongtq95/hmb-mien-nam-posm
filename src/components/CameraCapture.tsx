import React, { useEffect, useRef, useState, useCallback } from 'react';
import { ArrowLeft, AlertTriangle, RefreshCw, SwitchCamera, Check } from 'lucide-react';
import { CapturedPhoto } from '../types/posm';

interface CameraCaptureProps {
  existingPhotos: CapturedPhoto[];
  maxPhotos?: number;
  onCapturePhoto: (photo: CapturedPhoto) => void;
  onBack: () => void;
  onFinishToReview: () => void;
}

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.82;

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  existingPhotos,
  maxPhotos = 3,
  onCapturePhoto,
  onBack,
  onFinishToReview,
}) => {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [hasMultipleCameras, setHasMultipleCameras] = useState(false);
  const [isStreamReady, setIsStreamReady] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isFlashing, setIsFlashing] = useState(false);

  const currentIndex = Math.min(existingPhotos.length + 1, maxPhotos);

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
        setCameraError('Chưa được cấp quyền truy cập camera. Vui lòng bật quyền camera trong cài đặt trình duyệt.');
      } else if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
        setCameraError('Camera đang được sử dụng bởi ứng dụng khác. Hãy đóng ứng dụng đó rồi thử lại.');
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

    ctx.drawImage(video, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);

    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 160);

    const captured: CapturedPhoto = {
      id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      dataUrl,
      capturedAt: new Date().toISOString(),
      note: '',
      width: targetW,
      height: targetH,
    };

    onCapturePhoto(captured);
  };

  const handleToggleCamera = () => {
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  return (
    <main className="fixed inset-0 z-50 bg-black text-white flex flex-col md:flex-row overflow-hidden select-none">
      {/* Live Camera Viewfinder Area */}
      <div
        className="relative flex-1 bg-black flex items-center justify-center overflow-hidden"
        aria-label="Khung ngắm camera"
      >
        <video
          ref={videoRef}
          playsInline
          autoPlay
          muted
          className={`w-full h-full object-cover transition-opacity duration-200 ${
            isStreamReady ? 'opacity-100' : 'opacity-0'
          }`}
        />

        {/* Shutter Flash Overlay */}
        {isFlashing && <div className="absolute inset-0 bg-white/75 pointer-events-none" />}

        {/* Top Bar Overlay */}
        <div className="absolute top-0 left-0 right-0 p-3 sm:p-4 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2 z-20 pointer-events-none">
          <button
            type="button"
            onClick={() => {
              stopStream();
              onBack();
            }}
            className="pointer-events-auto inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-full bg-black/65 hover:bg-black/80 border border-white/15 text-white text-xs sm:text-sm font-semibold backdrop-blur-sm transition-colors"
          >
            <ArrowLeft className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Quay lại</span>
          </button>

          <div className="px-3.5 py-2 rounded-full bg-black/65 border border-white/15 backdrop-blur-sm text-center max-w-[60%] sm:max-w-md">
            <span className="text-xs sm:text-sm font-semibold text-white">
              Ảnh {currentIndex}/{maxPhotos}
            </span>
            <span className="hidden sm:inline text-xs text-white/85 ml-2">
              Chụp rõ kệ POSM hoặc bảng hiệu. Có thể xoay ngang.
            </span>
          </div>

          <div className="w-[88px] flex justify-end">
            {hasMultipleCameras && isStreamReady && (
              <button
                type="button"
                onClick={handleToggleCamera}
                aria-label="Đổi camera trước/sau"
                title="Đổi camera"
                className="pointer-events-auto inline-flex items-center justify-center w-10 h-10 rounded-full bg-black/65 hover:bg-black/80 border border-white/15 text-white backdrop-blur-sm"
              >
                <SwitchCamera className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Mobile instruction helper below top bar */}
        {isStreamReady && (
          <div className="sm:hidden absolute top-[calc(4.25rem+env(safe-area-inset-top))] left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/55 text-[11px] text-white/90 whitespace-nowrap pointer-events-none">
            Chụp rõ kệ POSM hoặc bảng hiệu. Có thể xoay ngang.
          </div>
        )}

        {/* Framing guide corners when active */}
        {isStreamReady && !cameraError && (
          <div className="pointer-events-none absolute inset-8 sm:inset-14 border border-white/15 rounded-2xl">
            <span className="absolute -top-0.5 -left-0.5 w-6 h-6 border-t-2 border-l-2 border-white/75 rounded-tl-xl" />
            <span className="absolute -top-0.5 -right-0.5 w-6 h-6 border-t-2 border-r-2 border-white/75 rounded-tr-xl" />
            <span className="absolute -bottom-0.5 -left-0.5 w-6 h-6 border-b-2 border-l-2 border-white/75 rounded-bl-xl" />
            <span className="absolute -bottom-0.5 -right-0.5 w-6 h-6 border-b-2 border-r-2 border-white/75 rounded-br-xl" />
          </div>
        )}

        {/* Camera Error / No Hardware Alert (strictly camera-only, no gallery fallback) */}
        {cameraError && (
          <div className="absolute inset-0 flex items-center justify-center p-5 z-10">
            <div className="max-w-sm w-full rounded-2xl bg-[#2A1F14]/95 border border-[#F59E0B]/50 p-5 text-center space-y-3 shadow-2xl">
              <div className="w-11 h-11 rounded-full bg-[#F59E0B]/20 text-[#FBBF24] flex items-center justify-center mx-auto">
                <AlertTriangle className="w-6 h-6" aria-hidden="true" />
              </div>
              <p className="text-sm font-semibold text-[#FEF3C7] leading-relaxed">{cameraError}</p>
              <p className="text-xs text-[#FDE68A]/80 leading-relaxed">
                Hệ thống nghiệm thu POSM yêu cầu chụp trực tiếp từ camera tại cửa hàng.
              </p>
              <div className="pt-1 flex items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={startCamera}
                  className="inline-flex items-center gap-1.5 min-h-[42px] px-4 py-2 rounded-xl bg-[#F59E0B] hover:bg-[#D97706] text-[#1F1A1A] text-sm font-bold transition-colors"
                >
                  <RefreshCw className="w-4 h-4" aria-hidden="true" />
                  <span>Thử lại</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Hidden canvas for image capture */}
        <canvas ref={canvasRef} className="hidden" />
      </div>

      {/* Control Rail: Bottom bar on mobile portrait, Right rail on desktop/landscape */}
      <div className="bg-[#242020] border-t md:border-t-0 md:border-l border-white/10 px-5 py-4 pb-[calc(1rem+env(safe-area-inset-bottom))] md:py-6 md:px-4 md:w-32 flex md:flex-col items-center justify-between gap-4 shrink-0">
        {/* Captured thumbnails preview */}
        <div className="w-20 md:w-full flex md:flex-col items-center justify-start md:justify-center gap-1.5">
          {existingPhotos.length > 0 ? (
            <div className="flex md:flex-col items-center gap-1.5">
              {existingPhotos.map((p, idx) => (
                <div
                  key={p.id}
                  className="relative w-11 h-11 rounded-lg overflow-hidden border border-white/40 shrink-0"
                >
                  <img
                    src={p.dataUrl}
                    alt={`Ảnh ${idx + 1}`}
                    className="w-full h-full object-cover"
                  />
                  <span className="absolute bottom-0 right-0 bg-black/75 text-[10px] font-bold px-1">
                    {idx + 1}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <span className="text-[11px] text-white/50 text-center">0/{maxPhotos} ảnh</span>
          )}
        </div>

        {/* Shutter Button */}
        <button
          type="button"
          onClick={handleTakePhoto}
          disabled={!isStreamReady || existingPhotos.length >= maxPhotos}
          aria-label="Chụp"
          className={`flex flex-col items-center gap-1.5 transition-transform active:scale-95 ${
            !isStreamReady || existingPhotos.length >= maxPhotos
              ? 'opacity-40 cursor-not-allowed'
              : 'cursor-pointer'
          }`}
        >
          <span className="w-[70px] h-[70px] rounded-full border-[4px] border-white p-1 flex items-center justify-center">
            <span className="w-full h-full rounded-full bg-white hover:bg-[#FCE8E9] transition-colors" />
          </span>
          <span className="text-xs font-semibold text-white">Chụp</span>
        </button>

        {/* Proceed to review button once >= 1 photo captured */}
        <div className="w-20 md:w-full flex justify-end md:justify-center">
          {existingPhotos.length > 0 && (
            <button
              type="button"
              onClick={() => {
                stopStream();
                onFinishToReview();
              }}
              className="inline-flex items-center justify-center gap-1 min-h-[42px] px-3 py-2 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white text-xs font-bold transition-colors whitespace-nowrap"
            >
              <Check className="w-4 h-4 shrink-0" aria-hidden="true" />
              <span>Xem ({existingPhotos.length})</span>
            </button>
          )}
        </div>
      </div>
    </main>
  );
};
