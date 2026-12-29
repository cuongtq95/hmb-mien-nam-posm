import {request,isDemoMode} from '../services/posmApi';
import {normalizeLookupPhone} from '../utils/format';
import React, { useState, useMemo, useRef, useEffect } from 'react';
import { Search, MapPin, X } from 'lucide-react';
import { Dealer } from '../types/posm';
import { normalizeText } from '../utils/format';

interface DealerComboboxProps {
  id: string;
  label: string;
  required?: boolean;
  placeholder?: string;
  dealers: Dealer[];
  isLoading?: boolean;
  onSelect: (dealer: Dealer) => void;
}

export const DealerCombobox: React.FC<DealerComboboxProps> = ({
  id,
  label,
  required = false,
  placeholder = 'Mã, tên hoặc khu vực',
  dealers,
  isLoading = false,
  onSelect,
}) => {
  const [query, setQuery] = useState('');
  const [isOpen, setIsOpen] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [phoneCodes,found] = useState<string[]>([]);
  const [message,notify] = useState('');
  const phone = normalizeLookupPhone(query);
  useEffect(()=>{
    found([]);notify('');
    if(!phone || isDemoMode())return;
    let active=true;
    notify('Đang tra SĐT khách hàng…');
    const timer=setTimeout(()=>{
      request({action:'customerPhone',phone},AbortSignal.timeout(18000)).then(res=>{
        if(active){found(res.codes);notify('')}
      }).catch(()=>{if(active)notify('Không tra được SĐT. Thử lại bằng mã KH.')});
    },350);
    return ()=>{clearTimeout(timer);active=false}
  },[phone]);
  const searchIndex = useMemo(() => dealers.map(d =>
    normalizeText(`${d.code} ${d.name} ${d.province} ${d.district} ${d.region} ${d.address}`)
  ), [dealers]);

  const filteredDealers = useMemo(() => {
    const q = normalizeText(query);
    if (!q) return dealers.slice(0, 20);
    const matches: Dealer[] = [];
    for (let i = 0; i < dealers.length && matches.length < 30; i++) {
      if (searchIndex[i].includes(q) || phoneCodes.includes(dealers[i].code)) matches.push(dealers[i]);
    }
    return matches;
  }, [dealers, searchIndex, query, phoneCodes]);

  useEffect(() => {
    setHighlightedIndex(0);
  }, [query, dealers]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  useEffect(() => {
    if (isOpen) containerRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [highlightedIndex, isOpen]);

  const handleChoose = (dealer: Dealer) => {
    onSelect(dealer);
    setQuery('');
    setIsOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (e.key === 'ArrowDown' || e.key === 'Enter')) {
      setIsOpen(true);
      return;
    }
    if (!isOpen) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredDealers.length > 0 ? (prev + 1) % filteredDealers.length : 0
      );
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlightedIndex((prev) =>
        filteredDealers.length > 0
          ? (prev - 1 + filteredDealers.length) % filteredDealers.length
          : 0
      );
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const target = filteredDealers[highlightedIndex];
      if (target) handleChoose(target);
    } else if (e.key === 'Escape') {
      setIsOpen(false);
    }
  };

  return (
    <div ref={containerRef} className="relative">
      <label htmlFor={id} className="block text-sm font-semibold text-[#2A2222] mb-1.5">
        {label}
        {required && <span className="text-[#C8161D] ml-0.5">*</span>}
      </label>

      <div className="relative">
        <Search
          className="w-4 h-4 text-[#8C7B7B] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
          aria-hidden="true"
        />
        <input
          ref={inputRef}
          id={id}
          type="text"
          role="combobox"
          aria-expanded={isOpen}
          aria-controls={`${id}-listbox`}
          aria-activedescendant={isOpen && filteredDealers[highlightedIndex] ? `${id}-option-${highlightedIndex}` : undefined}
          aria-autocomplete="list"
          autoComplete="off"
          value={query}
          placeholder={isLoading ? 'Đang tải danh sách đại lý...' : placeholder}
          aria-busy={isLoading}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
          className="w-full min-h-[46px] pl-10 pr-9 py-2.5 rounded-xl border border-[#DFD5D5] bg-white text-sm text-[#1F1A1A] placeholder:text-[#9A8C8C] focus:outline-none focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/15 transition-all"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery('');
              inputRef.current?.focus();
            }}
            aria-label="Xóa từ khóa tìm đại lý"
            className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[#8C7B7B] hover:text-[#1F1A1A] hover:bg-[#F5EFEF]"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {isOpen && (
        <ul
          id={`${id}-listbox`}
          role="listbox"
          aria-label="Kết quả tìm đại lý"
          className="absolute z-20 mt-1.5 w-full max-h-[min(18rem,42dvh)] overflow-y-auto rounded-xl bg-white border border-[#E6DCDC] shadow-lg py-1.5 divide-y divide-[#F5EFEF]"
        >
          {isLoading ? (
            <li role="status" className="px-4 py-4 text-sm text-stone-600">Đang tải đại lý. Bạn có thể nhập từ khóa trước.</li>
          ) : message && !filteredDealers.length ? <li className="p-3 text-sm">{message}</li> : filteredDealers.length === 0 ? (
            <li className="px-4 py-4 text-sm text-[#7A6A6A] text-center">
              Không tìm thấy đại lý phù hợp với &ldquo;{query}&rdquo;.
            </li>
          ) : (
            filteredDealers.map((dealer, index) => {
              const isHighlighted = index === highlightedIndex;
              return (
                <li
                  key={dealer.code}
                  id={`${id}-option-${index}`}
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseEnter={() => setHighlightedIndex(index)}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => handleChoose(dealer)}
                  className={`px-3.5 py-2.5 cursor-pointer transition-colors ${
                    isHighlighted ? 'bg-[#FFF5F5]' : 'hover:bg-[#FAF7F7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="min-w-0 break-words font-semibold text-sm text-[#1F1A1A]">{dealer.name}</span>
                    <span className="shrink-0 text-xs font-bold text-[#B8141B] bg-[#FFF0F0] border border-[#F7D1D3] px-2 py-0.5 rounded-md tabular-nums">
                      {dealer.code}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-1 text-xs text-[#6B5E5E]">
                    <MapPin className="w-3.5 h-3.5 shrink-0 text-[#9B8989]" aria-hidden="true" />
                    <span className="truncate">
                      {dealer.province} · {dealer.district} · {dealer.region}
                    </span>
                  </div>
                </li>
              );
            })
          )}
        </ul>
      )}
    </div>
  );
};
