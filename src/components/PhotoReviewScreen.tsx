import React from 'react';
import { formatGpsLine } from '../utils/timemark';
import {
  Camera,
  Trash2,
  Send,
  ArrowLeft,
  Store,
  User,
  CheckCircle2,
  Search,
  Plus,
  Loader2,
  Expand,
  X,
} from 'lucide-react';
import { CapturedPhoto, Dealer, PosmSubmission } from '../types/posm';
import { formatDateTimeVN } from '../utils/format';
import { StatusBadge } from './StatusBadge';

function PhotoPreview({ photo, number }: { photo: CapturedPhoto; number: number }) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [zoom, setZoom] = React.useState(false);

  return (
    <>
      <button type="button" aria-label={`Xem lớn ảnh ${number}`}
        className="absolute inset-0 w-full h-full" onClick={() => dialog.current?.showModal()}>
        <img src={photo.dataUrl} alt={`Ảnh nghiệm thu ${number}`} className="w-full h-full object-contain" />
        <span className="absolute top-2 left-2 inline-flex items-center gap-1.5 px-2 py-1 rounded-md bg-black/70 text-white text-xs font-bold">
          <Expand className="size-3.5" aria-hidden="true" /> Ảnh {number}
        </span>
      </button>
      <dialog ref={dialog} aria-label={`Xem ảnh ${number}`} onClose={() => setZoom(false)}
        className="m-auto w-screen h-dvh max-w-none max-h-none bg-black text-white overflow-hidden backdrop:bg-black">
        <div className="flex flex-col h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
          <div className="flex items-center justify-between px-4 py-1 text-sm font-semibold">
            Ảnh {number}
            <button type="button" onClick={() => dialog.current?.close()} className="flex items-center gap-2 min-h-11 px-2">
              <X className="size-5" aria-hidden="true" /> Đóng
            </button>
          </div>
          <div className="flex-1 min-h-0 overflow-auto overscroll-contain">
            <button type="button" className={zoom ? 'block w-[200%] h-[200%]' : 'block w-full h-full'}
              aria-label={zoom ? 'Thu nhỏ' : 'Phóng to'} onClick={() => setZoom(!zoom)}>
              <img src={photo.dataUrl} alt="" className="w-full h-full object-contain" />
            </button>
          </div>
        </div>
      </dialog>
    </>
  );
}

interface PhotoReviewScreenProps {
  minimum:number;
  dealer: Dealer;
  tdvName: string;
  tdvPhone: string;
  note: string;
  program: string;
  period: string;
  photos: CapturedPhoto[];
  isSubmitting: boolean;
  submitError: string | null;
  onUpdatePhotoNote: (photoId: string, note: string) => void;
  onRemovePhoto: (photoId: string) => void;
  onCaptureMore: () => void;
  onBackToForm: () => void;
  onSubmit: () => void;
}

export const PhotoReviewScreen: React.FC<PhotoReviewScreenProps> = ({
  dealer,
  tdvName,
  tdvPhone,
  note,
  program,
  period,
  photos, minimum,
  isSubmitting,
  submitError,
  onUpdatePhotoNote,
  onRemovePhoto,
  onCaptureMore,
  onBackToForm,
  onSubmit,
}) => {
  const canAddMore = photos.length < 3;
  const kb=Math.ceil(photos.reduce((total,p)=>total+p.dataUrl.length*.75,0)/1024)
  const missing=minimum-photos.length

  return (
    <section aria-labelledby="review-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBackToForm}
          disabled={isSubmitting}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#5E5050] hover:text-[#1F1A1A]"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          <span>Sửa thông tin</span>
        </button>

        <span className="text-xs font-semibold text-[#7A6B6B] tabular-nums">
          Đã chụp {photos.length}/3 ảnh
        </span>
      </div>

      <h1
        id="review-heading"
        className="text-2xl sm:text-[28px] font-extrabold text-[#1F1A1A] tracking-tight"
      >
        Kiểm tra ảnh trước khi gửi
      </h1>

      {/* Compact info summary */}
      <div className="bg-white rounded-2xl border border-[#EAE0E0] p-4 grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
        <div className="flex items-start gap-2.5">
          <Store className="w-4 h-4 text-[#C8161D] mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-bold text-[#1F1A1A] break-words">
              {dealer.name} <span className="text-[#C8161D] font-semibold">({dealer.code})</span>
            </p>
            <p className="text-xs text-[#6B5E5E]">
              <strong className="block text-[#C8161D]">{program}</strong>
              {dealer.province} · {dealer.district} · {period}
            </p>
          </div>
        </div>

        <div className="flex items-start gap-2.5">
          <User className="w-4 h-4 text-[#C8161D] mt-0.5 shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-semibold text-[#1F1A1A]">
              {tdvName} · <span className="tabular-nums">{tdvPhone}</span>
            </p>
            {note && <p className="text-xs text-[#6B5E5E] break-words">Ghi chú: {note}</p>}
          </div>
        </div>
      </div>

      {/* Captured photos list */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {photos.map((photo, index) => (
          <div
            key={photo.id}
            className="bg-white rounded-2xl border border-[#EAE0E0] overflow-hidden flex flex-col shadow-[0_1px_3px_rgba(24,16,16,0.04)]"
          >
            <div className="relative aspect-[4/3] bg-[#121010] overflow-hidden">
              <PhotoPreview photo={photo} number={index + 1} />
              <button
                type="button"
                onClick={() => onRemovePhoto(photo.id)}
                disabled={isSubmitting}
                aria-label={`Xóa ảnh ${index + 1}`}
                className="absolute top-2 right-2 p-3 sm:p-2 rounded-lg bg-black/65 hover:bg-[#C8161D] text-white transition-colors"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
              <div className="space-y-0.5">
                <p className="text-[11px] text-[#7D6E6E] tabular-nums">
                  Chụp lúc {formatDateTimeVN(photo.capturedAt)}
                </p>
                {photo.gps && (
                  <p className="text-[11px] text-[#6B5E5E] tabular-nums">
                    {formatGpsLine(photo.gps)}
                    <span className="block">{photo.address ? 'Google Maps (ước tính) · ' + photo.address : 'Đã ghi tọa độ GPS'}</span>
                    {photo.gps.accuracy > 50 && <strong className="block text-amber-800 bg-amber-100 p-1">GPS ±{Math.ceil(photo.gps.accuracy)} m · Đối chiếu bảng hiệu</strong>}
                  </p>
                )}
              </div>
              <input
                type="text"
                value={photo.note}
                onChange={(e) => onUpdatePhotoNote(photo.id, e.target.value)}
                disabled={isSubmitting}
                aria-label={`Ghi chú ảnh ${index + 1}`}
                placeholder="Ghi chú ảnh"
                className="w-full px-2.5 py-2 rounded-lg border border-[#E5DADA] text-xs text-[#1F1A1A] focus:outline-none focus:border-[#C8161D]"
              />
            </div>
          </div>
        ))}

        {canAddMore && (
          <button
            type="button"
            onClick={onCaptureMore}
            disabled={isSubmitting}
            className="hidden sm:flex min-h-[210px] rounded-2xl border-2 border-dashed border-[#DFC7C8] bg-[#FFF9F9] hover:bg-[#FFF2F2] text-[#B8141B] flex-col items-center justify-center gap-2 p-4 transition-colors"
          >
            <span className="w-11 h-11 rounded-full bg-white border border-[#F4C7C9] flex items-center justify-center">
              <Plus className="w-5 h-5" aria-hidden="true" />
            </span>
            <span className="text-sm font-bold">Chụp thêm ảnh</span>
            <span className="text-xs text-[#7D6E6E]">
              Còn tối đa {3 - photos.length} ảnh (chụp bảng hiệu nếu cần)
            </span>
          </button>
        )}
      </div>

      {missing>0&&<p role="status" className="text-sm font-bold text-amber-900">Cần chụp thêm {missing} ảnh. Chương trình yêu cầu tối thiểu {minimum} ảnh.</p>}
      {submitError && (
        <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
          {submitError}
        </div>
      )}

      <p className="text-sm text-amber-900">Sau khi gửi, mọi người có thể xem ghi chú, tải ảnh gốc và xem toàn bộ watermark.</p>
      <div className="flex flex-col-reverse sm:flex-row items-stretch sm:items-center gap-3 pt-1">
        {canAddMore && (
          <button
            type="button"
            onClick={onCaptureMore}
            disabled={isSubmitting}
            className="min-h-[48px] px-4 py-3 rounded-2xl bg-white hover:bg-[#FFF5F5] border border-[#C8161D] text-[#C8161D] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
          >
            <Camera className="w-4 h-4" aria-hidden="true" />
            <span>Chụp thêm ảnh</span>
          </button>
        )}

        <button
          type="button"
          onClick={onSubmit}
          disabled={isSubmitting || missing>0}
          className="flex-1 min-h-[50px] px-5 py-3 rounded-2xl bg-[#C8161D] hover:bg-[#A81117] disabled:bg-[#E7D4D5] disabled:text-[#9A7E7F] text-white font-bold text-sm sm:text-base inline-flex items-center justify-center gap-2 shadow-sm transition-colors"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="w-5 h-5 animate-spin" aria-hidden="true" />
              <span role="status">Đang gửi {photos.length} ảnh (~{kb} KB)…</span>
            </>
          ) : (
            <>
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Gửi nghiệm thu ({photos.length} ảnh)</span>
            </>
          )}
        </button>
      </div>
    </section>
  );
};

interface SubmitSuccessScreenProps {
  stops:{d:Dealer;label:string}[];
  onNext:(d:Dealer)=>void;
  submission: PosmSubmission;
  onGoToLookup: () => void;
  onStartNew: () => void;
}

export const SubmitSuccessScreen: React.FC<SubmitSuccessScreenProps> = ({
  submission, stops, onNext,
  onGoToLookup,
  onStartNew,
}) => {
  React.useLayoutEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
  }, []);

  return (
    <section className="bg-white rounded-2xl border border-[#EAE0E0] shadow-sm p-6 sm:p-8 text-center space-y-5 max-w-xl mx-auto">
      <div className="w-14 h-14 rounded-full bg-[#DCFCE7] text-[#166534] flex items-center justify-center mx-auto">
        <CheckCircle2 className="w-8 h-8" aria-hidden="true" />
      </div>

      <div className="space-y-1.5">
        <h1 className="text-xl sm:text-2xl font-extrabold text-[#1F1A1A]">
          Đã gửi nghiệm thu thành công
        </h1>
        <p className="text-sm text-[#6B5E5E]">
          {submission.storageWarning ? 'Máy chủ đã nhận phiếu. Không thể cập nhật đầy đủ lịch sử trên máy.' : 'Phiếu đã được lưu vào hệ thống và lịch sử trên thiết bị này.'}
        </p>
      </div>

      <div className="rounded-xl bg-[#FAF7F7] border border-[#ECE2E2] p-4 text-left space-y-2 text-sm">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <span className="shrink-0 text-[#6B5E5E]">Mã phiếu</span>
          <span className="font-bold text-[#1F1A1A] tabular-nums max-sm:text-[13px]">{submission.id}</span>
        </div>
        <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
          <span className="shrink-0 text-[#6B5E5E]">Đại lý</span>
          <span className="font-semibold text-[#1F1A1A] sm:text-right">
            {submission.dealerName} ({submission.dealerCode})
            <span className="block text-[#C8161D]">{submission.program}</span>
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="shrink-0 text-[#6B5E5E]">Thời gian gửi</span>
          <span className="font-medium text-[#1F1A1A] tabular-nums">
            {formatDateTimeVN(submission.submittedAt)}
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="shrink-0 text-[#6B5E5E]">Số ảnh đính kèm</span>
          <span className="font-semibold text-[#1F1A1A] tabular-nums">
            {submission.photoCount} ảnh
          </span>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="shrink-0 text-[#6B5E5E]">Trạng thái</span>
          <StatusBadge status={submission.status} />
        </div>
      </div>

      {stops.length>0&&<div className="space-y-1 text-left">
        <h2 className="text-sm font-bold">Điểm tiếp theo của TDV</h2>
        {stops.map(({d,label})=><button type="button" key={d.code} onClick={()=>onNext(d)} className="w-full text-left text-sm rounded-xl border border-stone-200 p-3">
          <strong>{d.name}</strong><span className="block text-xs text-red-800">{[d.code,d.district,label].filter(Boolean).join(' · ')}</span>
        </button>)}
      </div>}
      <div className="flex flex-col sm:flex-row gap-3 pt-1">
        <button
          type="button"
          onClick={onGoToLookup}
          className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-white hover:bg-[#FFF5F5] border border-[#C8161D] text-[#C8161D] font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Search className="w-4 h-4" aria-hidden="true" />
          <span>Xem trong Tra cứu</span>
        </button>

        <button
          type="button"
          onClick={onStartNew}
          className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#C8161D] hover:bg-[#A81117] text-white font-bold text-sm inline-flex items-center justify-center gap-2 transition-colors"
        >
          <Camera className="w-4 h-4" aria-hidden="true" />
          <span>Nghiệm thu đại lý khác</span>
        </button>
      </div>
    </section>
  );
};
