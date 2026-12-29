import React, { useState } from 'react';
import { History } from 'lucide-react';

interface HeaderProps {
  online:boolean;
  demoMode: boolean;
  onOpenHistory: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  demoMode, online,
  onOpenHistory,
}) => {
  const label=!online?'Ngoại tuyến':demoMode?'Dữ liệu mẫu':'Trực tuyến'
  const [logoError, setLogoError] = useState(false);

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-[#EAE0E0] sm:border-b-2 sm:border-[#C8161D] pt-[env(safe-area-inset-top)]">
      <div className="max-w-4xl mx-auto px-2 min-[375px]:px-3 sm:px-6 py-0.5 sm:py-3 flex items-center justify-between gap-2 sm:gap-3">
        {/* Brand left */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0">
          {!logoError ? (
            <img
              src="./logo-hmb-mien-nam.png"
              alt="HMB Miền Nam"
              onError={() => setLogoError(true)}
              className="h-8 max-w-16 sm:h-9 sm:max-w-none w-auto object-contain shrink-0"
            />
          ) : (
            <span className="font-extrabold text-[#C8161D] text-sm sm:text-lg tracking-tight shrink-0">
              HMB<span className="hidden sm:inline"> MIỀN NAM</span>
            </span>
          )}
          <span className="h-5 w-px bg-[#E5DADA] shrink-0" aria-hidden="true" />
          <div className="min-w-0">
            <p className="font-bold text-[#1F1A1A] text-[13px] min-[375px]:text-sm sm:text-base tracking-tight leading-tight whitespace-nowrap">
              POSM - HMB Miền Nam
            </p>
            <p className="sm:hidden flex items-center gap-1.5 mt-0.5 text-[11px] font-medium text-[#625858]">
              <span aria-hidden="true" className={`size-1.5 rounded-full ${!online||demoMode ? 'bg-amber-500' : 'bg-emerald-600'}`} />
              {label}
            </p>
          </div>
        </div>

        {/* Status badge & History button */}
        <div className="flex items-center gap-2.5 shrink-0">
          <span
            className={`hidden sm:inline-flex items-center px-2.5 py-1 rounded-full text-[11px] font-semibold border ${
              !online||demoMode
                ? 'bg-[#FFF5F5] text-[#A81117] border-[#F4C7C9]'
                : 'bg-[#ECFDF5] text-[#047857] border-[#A7F3D0]'
            }`}
          >
            {label}
          </span>

          <button
            type="button"
            onClick={onOpenHistory}
            aria-label="Lịch sử nghiệm thu"
            className="inline-flex items-center gap-1.5 min-h-11 min-w-11 justify-center px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#FFF5F5] hover:bg-[#FCE8E9] border border-[#F4C7C9] text-[#B8141B] text-xs sm:text-sm font-semibold transition-colors active:scale-[0.98]"
          >
            <History className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span className="hidden min-[375px]:inline">Lịch sử</span>
          </button>
        </div>
      </div>
    </header>
  );
};
