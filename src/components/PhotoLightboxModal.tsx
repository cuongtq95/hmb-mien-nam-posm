import { getPrivatePhoto } from '../services/posmApi';
import React, { useEffect, useState } from 'react';
import { X, Loader2 } from 'lucide-react';
import { PosmSubmission } from '../types/posm';
import { loadPhotoDataUrl } from '../services/localStorageDb';
import { formatDateTimeVN } from '../utils/format';

interface PhotoLightboxModalProps {
  submission: PosmSubmission | null;
  onClose: () => void;
}

interface ResolvedPhoto {
  id: string;
  src: string;
  note?: string;
}

export const PhotoLightboxModal: React.FC<PhotoLightboxModalProps> = ({
  submission,
  onClose,
}) => {
  const [resolved, setResolved] = useState<ResolvedPhoto[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  useEffect(() => {
    if (!submission) {
      setResolved([]);
      return;
    }

    let cancelled = false;
    setIsLoading(true);

    Promise.all(
      submission.photos.map(async (photo): Promise<ResolvedPhoto | null> => {
        if (photo.url) {
          return { id: photo.id, src: photo.url, note: photo.note };
        }
        if (photo.localKey) {
          const dataUrl = await loadPhotoDataUrl(photo.localKey);
          if (dataUrl) {
            return { id: photo.id, src: dataUrl, note: photo.note };
          }
        }
        if (!submission.isLocalOnly) {
          try {
            const src = await getPrivatePhoto(submission.id, photo.id);
            return { id: photo.id, src, note: photo.note };
          } catch {
            return null;
          }
        }
        return null;
      })
    ).then((items) => {
      if (!cancelled) {
        setResolved(items.filter((i): i is ResolvedPhoto => i !== null));
        setIsLoading(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [submission]);

  useEffect(() => {
    if (!submission) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [submission, onClose]);

  if (!submission) return null;

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Xem ảnh nghiệm thu"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-3xl max-h-[88vh] rounded-2xl overflow-hidden flex flex-col shadow-2xl">
        <div className="px-5 py-3.5 border-b border-[#EFE6E6] flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-bold text-sm sm:text-base text-[#1F1A1A] truncate">
              {submission.dealerName} ({submission.dealerCode})
            </h2>
            <p className="text-xs text-[#6B5E5E] tabular-nums">
              {formatDateTimeVN(submission.submittedAt)} · TDV {submission.tdvName}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng xem ảnh"
            className="w-9 h-9 rounded-xl hover:bg-[#FAF5F5] text-[#6B5E5E] flex items-center justify-center"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 sm:p-5 overflow-y-auto space-y-4 bg-[#FAF7F7]">
          {isLoading ? (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-[#6B5E5E]">
              <Loader2 className="w-5 h-5 animate-spin text-[#C8161D]" />
              <span>Đang tải ảnh...</span>
            </div>
          ) : resolved.length === 0 ? (
            <div className="py-10 text-center text-sm text-[#7A6B6B]">
              Không còn dữ liệu ảnh đính kèm trên thiết bị cho phiếu này.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {resolved.map((photo, index) => (
                <figure
                  key={photo.id}
                  className="bg-white rounded-xl border border-[#EAE0E0] overflow-hidden"
                >
                  <img
                    src={photo.src}
                    alt={`Ảnh nghiệm thu ${index + 1}`}
                    className="w-full max-h-80 object-contain bg-black"
                  />
                  <figcaption className="px-3 py-2 text-xs text-[#5E5050]">
                    <span className="font-bold text-[#1F1A1A]">Ảnh {index + 1}</span>
                    {photo.note ? ` · ${photo.note}` : ''}
                  </figcaption>
                </figure>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
