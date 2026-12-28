import React, { useEffect } from 'react';
import { History, X, Image as ImageIcon, ExternalLink } from 'lucide-react';
import { PosmSubmission } from '../types/posm';
import { formatDateTimeVN } from '../utils/format';
import { StatusBadge } from './StatusBadge';

interface LocalHistoryModalProps {
  isOpen: boolean;
  submissions: PosmSubmission[];
  onClose: () => void;
  onInspectInLookup: (submission: PosmSubmission) => void;
  onPreviewPhotos: (submission: PosmSubmission) => void;
}

export const LocalHistoryModal: React.FC<LocalHistoryModalProps> = ({
  isOpen,
  submissions,
  onClose,
  onInspectInLookup,
  onPreviewPhotos,
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-history-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-lg max-h-[86dvh] rounded-2xl border border-[#EAE0E0] shadow-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#EFE6E6] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#C8161D]" aria-hidden="true" />
            <h2 id="local-history-title" className="text-base sm:text-lg font-bold text-[#1F1A1A]">
              Lịch sử trên máy
            </h2>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng lịch sử"
            className="w-9 h-9 rounded-xl hover:bg-[#FAF5F5] text-[#6B5E5E] hover:text-[#1F1A1A] flex items-center justify-center transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-3 sm:p-5 overflow-y-auto space-y-4">
          <p className="text-xs sm:text-sm text-[#6B5E5E]">
            Xem kết quả duyệt mới nhất ở tab Tra cứu.
          </p>

          {submissions.length === 0 ? (
            <div className="rounded-xl bg-[#FAF7F7] border border-[#EFE6E6] px-4 py-8 text-center text-sm text-[#7A6B6B]">
              Chưa có lượt gửi nào trên thiết bị này.
            </div>
          ) : (
            <ul className="space-y-3">
              {submissions.map((item) => {
                const hasPhotos = item.photos.some((p) => p.localKey || p.url);
                return (
                  <li
                    key={item.id}
                    className="rounded-xl border border-[#EAE0E0] bg-[#FCF9F9] p-3.5 space-y-2"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-bold text-sm text-[#1F1A1A] break-words">
                          {item.dealerName}{' '}
                          <span className="text-[#C8161D] font-semibold">({item.dealerCode})</span>
                        </p>
                        <p className="text-xs text-[#6B5E5E] tabular-nums">
                          {item.program && <strong className="block">{item.program}</strong>}
                          {formatDateTimeVN(item.submittedAt)} · {item.photoCount} ảnh
                        </p>
                      </div>
                      <StatusBadge status={item.status} />
                    </div>

                    {item.note && (
                      <p className="text-xs text-[#5E5050] line-clamp-2">{item.note}</p>
                    )}

                    <div className="flex items-center gap-2 pt-1">
                      {hasPhotos && (
                        <button
                          type="button"
                          onClick={() => onPreviewPhotos(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FFF5F5] border border-[#E6DADA] text-[#5E5050] text-xs font-semibold"
                        >
                          <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Xem ảnh</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          onClose();
                          onInspectInLookup(item);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FFF5F5] border border-[#F4C7C9] text-[#C8161D] text-xs font-semibold"
                      >
                        <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Tra cứu đại lý</span>
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
};
