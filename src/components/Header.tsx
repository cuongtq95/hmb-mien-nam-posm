import React, { useState } from 'react';
import { History } from 'lucide-react';

interface HeaderProps {
  demoMode: boolean;
  localHistoryCount: number;
  onOpenHistory: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  demoMode,
  localHistoryCount,
  onOpenHistory,
}) => {
  const [logoError, setLogoError] = useState(false);

  return (
    <header className="sticky top-0 z-30 bg-white border-b-2 border-[#C8161D] pt-[env(safe-area-inset-top)]">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-start sm:items-center justify-between gap-3">
        {/* Brand left */}
        <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
          {!logoError ? (
            <img
              src="./logo-hmb-mien-nam.png"
              alt="HMB Miền Nam"
              onError={() => setLogoError(true)}
              className="h-8 sm:h-9 w-auto object-contain shrink-0"
            />
          ) : (
            <span className="font-extrabold text-[#C8161D] text-lg tracking-tight shrink-0">
              HMB MIỀN NAM
            </span>
          )}
          <span className="h-5 w-px bg-[#E5DADA] shrink-0" aria-hidden="true" />
          <span className="font-bold text-[#1F1A1A] text-sm sm:text-base tracking-tight truncate">
            Nghiệm thu POSM
          </span>
        </div>

        {/* Status badge & History button */}
        <div className="flex flex-col-reverse sm:flex-row items-end sm:items-center gap-1.5 sm:gap-2.5 shrink-0">
          <span
            className={`inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              demoMode
                ? 'bg-[#FFF5F5] text-[#A81117] border-[#F4C7C9]'
                : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
            }`}
          >
            {demoMode ? 'Dữ liệu mẫu' : 'Trực tuyến'}
          </span>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex items-center gap-1.5 min-h-[38px] px-3 py-1.5 rounded-xl bg-[#FFF5F5] hover:bg-[#FCE8E9] border border-[#F4C7C9] text-[#B8141B] text-xs sm:text-sm font-semibold transition-colors active:scale-[0.98]"
          >
            <History className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Lịch sử</span>
            {localHistoryCount > 0 && (
              <span className="ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-[#C8161D] text-white text-[10px] font-bold tabular-nums">
                {localHistoryCount}
              </span>
            )}
          </button>
        </div>
      </div>
    </header>
  );
};
