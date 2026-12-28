import { warmPhoto } from '../services/posmApi';
import React, { useState, useMemo, useEffect } from 'react';
import {
  Store,
  Check,
  RefreshCw,
  Camera,
  ChevronDown,
  ChevronUp,
  Search,
  Image as ImageIcon,
  MessageSquare,
} from 'lucide-react';
import { Dealer, LookupMode, PosmStatus, PosmSubmission } from '../types/posm';
import { DealerCombobox } from './DealerCombobox';
import { StatusBadge } from './StatusBadge';
import {
  STATUS_DISPLAY_ORDER,
  STATUS_STYLES,
  formatDateTimeVN,
  formatDateVN,
  normalizeText,
  normalizeLookupPhone,
} from '../utils/format';

function captureMonth(date: Date) {
  const [, month, year] = formatDateVN(date).split('/');
  return year + '-' + month;
}

function photoMonths(item: PosmSubmission) {
  const months = new Set((item.publicMonths ?? []).map(m => m.slice(3) + '-' + m.slice(0, 2)));
  for (const photo of item.photos ?? []) {
    if (!photo.capturedAt) continue;
    const date = new Date(photo.capturedAt);
    if (Number.isFinite(date.getTime())) months.add(captureMonth(date));
  }
  return months;
}

interface LookupViewProps {
  loadingCatalog?: boolean;
  programs: string[];
  dealers: Dealer[];
  demoMode: boolean;
  initialMode?: LookupMode;
  initialDealer?: Dealer | null;
  initialPhone?: string;
  onLookupByDealer: (dealerCode: string) => Promise<PosmSubmission[]>;
  onLookupByPhone: (phone: string) => Promise<PosmSubmission[]>;
  onRetakeForDealer: (dealer: Dealer | null) => void;
  onPreviewSubmissionPhotos: (submission: PosmSubmission) => void;
}

interface DealerPeriodGroup {
  period: string;
  dealers: Array<{
    key: string;
    dealerCode: string;
    dealerName: string;
    dealerProvince: string;
    dealerDistrict: string;
    latestSubmission: PosmSubmission;
    submissions: PosmSubmission[];
  }>;
}

export const LookupView: React.FC<LookupViewProps> = ({
  dealers,
  loadingCatalog,
  programs,
  demoMode,
  initialMode = 'dealer',
  initialDealer = null,
  initialPhone = '',
  onLookupByDealer,
  onLookupByPhone,
  onRetakeForDealer,
  onPreviewSubmissionPhotos,
}) => {
  const [mode, setMode] = useState<LookupMode>(initialMode);

  // Mode 1: By dealer
  const [selectedDealer, setSelectedDealer] = useState<Dealer | null>(initialDealer);
  const [dealerResults, setDealerResults] = useState<PosmSubmission[]>([]);
  const [isLoadingDealer, setIsLoadingDealer] = useState(false);
  const [dealerError, setDealerError] = useState<string | null>(null);

  // Mode 2: By TDV phone
  const [phoneInput, setPhoneInput] = useState(initialPhone);
  const [searchedPhone, setSearchedPhone] = useState<string | null>(null);
  const [phoneResults, setPhoneResults] = useState<PosmSubmission[]>([]);
  const [isLoadingPhone, setIsLoadingPhone] = useState(false);
  const [phoneError, setPhoneError] = useState<string | null>(null);

  // Keep past programs selectable even if they have been removed from the catalog.
  const [program, setProgram] = useState('');
  const programOptions = useMemo(() => {
    const names = new Set(programs);
    for (const item of [...dealerResults, ...phoneResults]) {
      if (item.program) names.add(item.program);
    }
    if (program) names.add(program);
    return Array.from(names);
  }, [programs, dealerResults, phoneResults, program]);

  const [month, setMonth] = useState('');
  const monthOptions = useMemo(() => {
    const [year, current] = captureMonth(new Date()).split('-').map(Number);
    const months = new Set<string>();
    for (let i = 0; i < 12; i++) {
      months.add(captureMonth(new Date(Date.UTC(year, current - 1 - i, 1))));
    }
    for (const item of [...dealerResults, ...phoneResults]) {
      photoMonths(item).forEach(value => months.add(value));
    }
    if (month) months.add(month);
    return [...months].sort().reverse();
  }, [dealerResults, phoneResults, month]);

  const matchesFilters = React.useCallback((item: PosmSubmission) =>
    (!program || item.program === program) && (!month || photoMonths(item).has(month)),
    [program, month]
  );
  const filteredDealerResults = useMemo(
    () => dealerResults.filter(matchesFilters),
    [dealerResults, matchesFilters]
  );

  // Give quick filter changes time to settle before warming just the first visible report.
  const firstReport = filteredDealerResults[0];
  useEffect(() => {
    if (mode !== 'dealer' || !firstReport || isLoadingDealer) return;
    const timer = window.setTimeout(() => warmPhoto(firstReport), 450);
    return () => window.clearTimeout(timer);
  }, [firstReport, isLoadingDealer, mode]);

  // Phone dashboard filters
  const [selectedPeriod, setSelectedPeriod] = useState<string>('ALL');
  const [resultQuery, setResultQuery] = useState('');
  const [selectedStatusFilter, setSelectedStatusFilter] = useState<PosmStatus | null>(null);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});

  const dealerRequest = React.useRef(0);
  const fetchDealerHistory = async (dealer: Dealer) => {
    const request = ++dealerRequest.current;
    setSelectedDealer(dealer);
    setDealerError(null);
    setIsLoadingDealer(true);
    try {
      const list = await onLookupByDealer(dealer.code);
      if (request === dealerRequest.current) setDealerResults(list);
    } catch (err) {
      if (request === dealerRequest.current) setDealerError(err instanceof Error ? err.message : 'Không thể tra cứu lịch sử đại lý.');
    } finally {
      if (request === dealerRequest.current) setIsLoadingDealer(false);
    }
  };

  const fetchPhoneHistory = async (rawPhone: string) => {
    if (isLoadingPhone) return;
    const clean = normalizeLookupPhone(rawPhone);
    setSearchedPhone(null);
    setPhoneResults([]);
    if (!clean) {
      setPhoneError('Vui lòng nhập số điện thoại TDV hợp lệ để tra cứu.');
      return;
    }
    setPhoneError(null);
    setIsLoadingPhone(true);
    try {
      const list = await onLookupByPhone(clean);
      setPhoneResults(list);
      setSearchedPhone(clean);
      setSelectedPeriod('ALL');
      setSelectedStatusFilter(null);
      setResultQuery('');
      setExpandedKeys({});
    } catch (err) {
      setPhoneError(err instanceof Error ? err.message : 'Không thể tra cứu theo số điện thoại.');
    } finally {
      setIsLoadingPhone(false);
    }
  };

  // Sync external navigation into LookupView (e.g., from SubmitSuccess or LocalHistory)
  useEffect(() => {
    if (initialMode) setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialDealer) {
      fetchDealerHistory(initialDealer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialDealer?.code]);

  useEffect(() => {
    if (initialPhone && initialMode === 'phone') {
      setPhoneInput(initialPhone);
      fetchPhoneHistory(initialPhone);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialPhone, initialMode]);

  // Mode 1: Group dealer submissions by period
  const dealerGroupedByPeriod = useMemo(() => {
    const map = new Map<string, PosmSubmission[]>();
    for (const sub of filteredDealerResults) {
      const existing = map.get(sub.period) ?? [];
      existing.push(sub);
      map.set(sub.period, existing);
    }
    return Array.from(map.entries()).map(([period, items]) => ({
      period,
      items,
    }));
  }, [filteredDealerResults]);

  // Mode 2: Periods list from phone results
  const availablePeriods = useMemo(() => {
    const set = new Set<string>();
    for (const sub of phoneResults) {
      set.add(sub.period);
    }
    return Array.from(set);
  }, [phoneResults]);

  // Mode 2: Filter by period & search text first (for status chip counts & KPIs)
  const phonePeriodAndQueryFiltered = useMemo(() => {
    const q = normalizeText(resultQuery);
    return phoneResults.filter((sub) => {
      if (!matchesFilters(sub)) return false;
      if (selectedPeriod !== 'ALL' && sub.period !== selectedPeriod) return false;
      if (!q) return true;
      const hay = normalizeText(
        `${sub.dealerCode} ${sub.dealerName} ${sub.dealerProvince} ${sub.dealerDistrict} ${sub.program ?? ''}`
      );
      return hay.includes(q);
    });
  }, [phoneResults, matchesFilters, selectedPeriod, resultQuery]);

  // Group into Period -> Dealer items to determine latest submission per dealer-period
  const phoneGroupedBeforeStatus = useMemo<DealerPeriodGroup[]>(() => {
    const periodMap = new Map<string, Map<string, PosmSubmission[]>>();
    for (const sub of phonePeriodAndQueryFiltered) {
      if (!periodMap.has(sub.period)) {
        periodMap.set(sub.period, new Map());
      }
      const dealerMap = periodMap.get(sub.period)!;
      const list = dealerMap.get(sub.dealerCode) ?? [];
      list.push(sub);
      dealerMap.set(sub.dealerCode, list);
    }

    const groups: DealerPeriodGroup[] = [];
    for (const [period, dealerMap] of periodMap.entries()) {
      const dealerEntries = Array.from(dealerMap.entries()).map(([dealerCode, list]) => {
        const sorted = [...list].sort(
          (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
        );
        const latest = sorted[0];
        return {
          key: `${period}__${dealerCode}`,
          dealerCode,
          dealerName: latest.dealerName,
          dealerProvince: latest.dealerProvince,
          dealerDistrict: latest.dealerDistrict,
          latestSubmission: latest,
          submissions: sorted,
        };
      });
      dealerEntries.sort(
        (a, b) =>
          new Date(b.latestSubmission.submittedAt).getTime() -
          new Date(a.latestSubmission.submittedAt).getTime()
      );
      groups.push({ period, dealers: dealerEntries });
    }
    return groups;
  }, [phonePeriodAndQueryFiltered]);

  // Status chip counts based on each dealer-period's latest submission status
  const statusChipCounts = useMemo(() => {
    const counts = new Map<PosmStatus, number>();
    for (const group of phoneGroupedBeforeStatus) {
      for (const dealerEntry of group.dealers) {
        const status = dealerEntry.latestSubmission.status;
        counts.set(status, (counts.get(status) ?? 0) + 1);
      }
    }
    return STATUS_DISPLAY_ORDER.filter((st) => (counts.get(st) ?? 0) > 0).map((st) => ({
      status: st,
      count: counts.get(st) ?? 0,
    }));
  }, [phoneGroupedBeforeStatus]);

  // Final filtered period groups (applying selectedStatusFilter)
  const phoneFinalGroups = useMemo<DealerPeriodGroup[]>(() => {
    if (!selectedStatusFilter) return phoneGroupedBeforeStatus;
    return phoneGroupedBeforeStatus
      .map((group) => ({
        ...group,
        dealers: group.dealers.filter(
          (entry) => entry.latestSubmission.status === selectedStatusFilter
        ),
      }))
      .filter((group) => group.dealers.length > 0);
  }, [phoneGroupedBeforeStatus, selectedStatusFilter]);

  // KPI stats: unique dealer codes & total submissions in visible results
  const kpiStats = useMemo(() => {
    const uniqueDealerCodes = new Set<string>();
    let totalSubmissions = 0;
    for (const group of phoneFinalGroups) {
      for (const d of group.dealers) {
        uniqueDealerCodes.add(d.dealerCode);
        totalSubmissions += d.submissions.length;
      }
    }
    return {
      uniqueDealers: uniqueDealerCodes.size,
      totalSubmissions,
    };
  }, [phoneFinalGroups]);

  const toggleExpand = (key: string) => {
    setExpandedKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  return (
    <section aria-labelledby="lookup-heading" className="space-y-4">
      <h1
        id="lookup-heading"
        className="text-2xl sm:text-[28px] font-extrabold text-[#1F1A1A] tracking-tight"
      >
        Tra cứu nghiệm thu
      </h1>

      {!demoMode && (
        <p className="text-sm text-[#6B5E5E]">
          {mode === 'dealer' ? 'Xem phiếu và ảnh từ mọi thiết bị. Phản hồi duyệt chỉ hiện trên trình duyệt đã gửi.'
            : 'Nhập đầy đủ SĐT TDV để tìm phiếu từ mọi thiết bị. Chọn đại lý trong kết quả để xem ảnh.'}
        </p>
      )}

      {/* Segmented Mode Switcher */}
      <div
        role="group"
        aria-label="Cách tra cứu"
        className="inline-grid grid-cols-2 w-full sm:w-[400px] p-1.5 rounded-2xl bg-white border border-[#EAE0E0] shadow-[0_1px_2px_rgba(24,16,16,0.03)]"
      >
        <button
          type="button"
          onClick={() => setMode('dealer')}
          className={`min-h-11 px-1 sm:px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            mode === 'dealer'
              ? 'bg-[#FFF3F3] text-[#C8161D] border border-[#F4C7C9]'
              : 'text-[#5C4E4E] hover:text-[#1F1A1A] border border-transparent'
          }`}
        >
          Theo đại lý
        </button>
        <button
          type="button"
          onClick={() => setMode('phone')}
          className={`min-h-11 px-1 sm:px-4 py-2 rounded-xl text-sm font-bold transition-all ${
            mode === 'phone'
              ? 'bg-[#FFF3F3] text-[#C8161D] border border-[#F4C7C9]'
              : 'text-[#5C4E4E] hover:text-[#1F1A1A] border border-transparent'
          }`}
        >
          Theo SĐT TDV
        </button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)] rounded-2xl border border-[#EAE0E0] bg-white p-4 sm:p-5">
        <div className="min-w-0">
          <label htmlFor="lookup-program" className="mb-2 block text-sm font-bold">
            Chương trình
          </label>
          <select
            id="lookup-program"
            className="w-full min-h-11 rounded-xl border border-[#DFD5D5] bg-white px-2 text-base focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/20"
            value={program}
            onChange={event => {
              setProgram(event.target.value);
              setSelectedStatusFilter(null);
              setExpandedKeys({});
            }}
          >
            <option value="">Tất cả chương trình</option>
            {programOptions.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="lookup-month" className="mb-2 block text-sm font-bold">
            Tháng chụp
          </label>
          <select
            id="lookup-month"
            className="w-full min-h-11 rounded-xl border border-[#DFD5D5] bg-white px-2 text-base focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/20"
            value={month}
            onChange={event => {
              setMonth(event.target.value);
              setSelectedPeriod('ALL');
              setSelectedStatusFilter(null);
              setExpandedKeys({});
            }}
          >
            <option value="">Tất cả tháng</option>
            {monthOptions.map(key => (
              <option key={key} value={key}>{key.slice(5)}/{key.slice(0, 4)}</option>
            ))}
          </select>
        </div>
      </div>

      {/* MODE 1: BY DEALER */}
      {mode === 'dealer' && (
        <div className="space-y-4">
          {!selectedDealer ? (
            <div className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] p-4 sm:p-5">
              <DealerCombobox
                id="lookup-dealer-search"
                isLoading={loadingCatalog}
                label="Tìm đại lý"
                placeholder="Mã hoặc tên đại lý"
                dealers={dealers}
                onSelect={fetchDealerHistory}
              />
            </div>
          ) : (
            <>
              {/* Selected dealer summary card */}
              <div className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3 min-w-0">
                  <span className="mt-0.5 w-9 h-9 rounded-xl bg-[#FFF5F5] border border-[#F4C7C9] text-[#C8161D] flex items-center justify-center shrink-0">
                    <Store className="w-4 h-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-xs font-bold text-[#B8141B] bg-[#FFF5F5] border border-[#F4C7C9] px-2 py-0.5 rounded-md tabular-nums">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      <span>{selectedDealer.code}</span>
                    </div>
                    <h2 className="mt-1 text-base sm:text-lg font-bold text-[#1F1A1A]">
                      {selectedDealer.name}
                    </h2>
                    <p className="text-xs text-[#6B5E5E]">
                      {selectedDealer.province} · {selectedDealer.district}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    dealerRequest.current++;
                    setIsLoadingDealer(false);
                    setSelectedDealer(null);
                    setDealerResults([]);
                  }}
                  className="self-start sm:self-center inline-flex items-center justify-center min-h-[40px] px-4 py-2 rounded-xl bg-white hover:bg-[#FFF5F5] border border-[#C8161D] text-[#C8161D] text-xs sm:text-sm font-semibold transition-colors shrink-0"
                >
                  Tìm đại lý khác
                </button>
              </div>

              {/* History section header */}
              <div className="flex items-center justify-between gap-2 pt-1">
                <h3 className="text-sm sm:text-base font-bold text-[#1F1A1A]">
                  Lịch sử nghiệm thu ·{' '}
                  <span className="text-[#C8161D] tabular-nums">{filteredDealerResults.length} phiếu</span>
                </h3>

                <button
                  type="button"
                  onClick={() => fetchDealerHistory(selectedDealer)}
                  disabled={isLoadingDealer}
                  className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#C8161D] hover:text-[#A81117] px-2.5 py-1.5 rounded-lg hover:bg-white transition-colors"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isLoadingDealer ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                  <span>Cập nhật</span>
                </button>
              </div>

              {dealerError && (
                <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
                  {dealerError}
                </div>
              )}

              {isLoadingDealer ? (
                <div className="bg-white rounded-2xl border border-[#EAE0E0] p-8 text-center text-sm text-[#7A6B6B]">
                  Đang tải lịch sử nghiệm thu...
                </div>
              ) : dealerGroupedByPeriod.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE0E0] p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#3A3030]">
                    {program || month ? 'Không có phiếu phù hợp với bộ lọc đã chọn.' : 'Chưa có phiếu nghiệm thu nào cho đại lý này.'}
                  </p>
                  <p className="text-xs text-[#7A6B6B]">
                    Bấm nút bên dưới để mở camera chụp ảnh nghiệm thu ngay.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {dealerGroupedByPeriod.map((group) => (
                    <div
                      key={group.period}
                      className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] overflow-hidden"
                    >
                      <div className="px-4 sm:px-5 py-3 bg-[#FCF9F9] border-b border-[#EFE6E6] flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-[#1F1A1A]">{group.period}</span>
                        <span className="text-xs font-semibold text-[#7A6B6B] tabular-nums">
                          {group.items.length} phiếu
                        </span>
                      </div>

                      <ul className="divide-y divide-[#F3ECEC]">
                        {group.items.map((item) => {
                          const hasViewablePhotos = item.photoCount > 0;
                          return (
                            <li
                              key={item.id}
                              className="px-4 sm:px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                            >
                              <div className="space-y-1 min-w-0">
                                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                                  <span className="text-sm font-semibold text-[#1F1A1A] tabular-nums">
                                    {item.publicMonths ? item.dealerCode : formatDateTimeVN(item.submittedAt)}
                                  </span>
                                  <span className="text-xs text-[#7D6E6E]">
                                    {item.tdvName && 'TDV: ' + item.tdvName}
                                  </span>
                                  {item.photoCount > 0 && (
                                    <span className="text-xs text-[#7D6E6E] tabular-nums">
                                      · {item.photoCount} ảnh
                                    </span>
                                  )}
                                </div>
                                {item.program && <p className="text-xs font-semibold text-[#C8161D]">{item.program}</p>}
                                {item.note && (
                                  <p className="text-xs text-[#6B5E5E] leading-relaxed">
                                    {item.note}
                                  </p>
                                )}
                                {item.reviewNote && (
                                  <p className="inline-flex items-start gap-1 text-xs font-medium text-[#9A3412] bg-[#FFF7ED] px-2 py-1 rounded-lg">
                                    <MessageSquare className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                    <span>Phản hồi duyệt: {item.reviewNote}</span>
                                  </p>
                                )}
                              </div>

                              <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                                {hasViewablePhotos && (
                                  <button
                                    type="button"
                                    onPointerEnter={() => warmPhoto(item)}
                                    onClick={() => onPreviewSubmissionPhotos(item)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#FAF5F5] hover:bg-[#FCE8E9] border border-[#EBDADA] text-[#7A3538] text-xs font-semibold transition-colors"
                                  >
                                    <ImageIcon className="w-3.5 h-3.5" aria-hidden="true" />
                                    <span>Xem ảnh</span>
                                  </button>
                                )}
                                <StatusBadge status={item.status} />
                              </div>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}

              {/* Bottom CTA */}
              <div className="flex justify-end pt-1">
                <button
                  type="button"
                  onClick={() => onRetakeForDealer(selectedDealer)}
                  className="inline-flex items-center justify-center gap-2 min-h-[44px] px-4 py-2.5 rounded-xl bg-white hover:bg-[#FFF5F5] border border-[#C8161D] text-[#C8161D] text-sm font-bold transition-colors"
                >
                  <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>Chụp nghiệm thu lại</span>
                </button>
              </div>
            </>
          )}
        </div>
      )}

      {/* MODE 2: BY TDV PHONE */}
      {mode === 'phone' && (
        <div className="space-y-4">
          {/* Phone search card */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              fetchPhoneHistory(phoneInput);
            }}
            className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] p-4 sm:p-5 space-y-2.5"
          >
            <label
              htmlFor="lookup-phone-input"
              className="block text-sm font-bold text-[#1F1A1A]"
            >
              Số điện thoại TDV
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                id="lookup-phone-input"
                type="tel"
                inputMode="tel"
                disabled={isLoadingPhone}
                value={phoneInput}
                onChange={(e) => {
                  setPhoneInput(e.target.value);
                  setPhoneError(null);
                  setSearchedPhone(null);
                  setPhoneResults([]);
                }}
                placeholder="Nhập SĐT TDV"
                className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl border border-[#DFD5D5] bg-white text-sm text-[#1F1A1A] placeholder:text-[#9A8C8C] focus:outline-none focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/15 tabular-nums"
              />
              <button
                type="submit"
                disabled={isLoadingPhone}
                className="min-h-[46px] px-5 py-2.5 rounded-xl bg-[#C8161D] hover:bg-[#A81117] disabled:opacity-60 text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors shrink-0"
              >
                {searchedPhone ? (
                  <RefreshCw
                    className={`w-4 h-4 ${isLoadingPhone ? 'animate-spin' : ''}`}
                    aria-hidden="true"
                  />
                ) : (
                  <Search className="w-4 h-4" aria-hidden="true" />
                )}
                <span>{isLoadingPhone ? 'Đang tra cứu…' : searchedPhone ? 'Cập nhật' : 'Tra cứu'}</span>
              </button>
            </div>
            {demoMode && !searchedPhone && (
              <p className="text-xs text-[#7D6E6E]">
                SĐT dữ liệu mẫu để thử nhanh:{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPhoneInput('0901234567');
                    fetchPhoneHistory('0901234567');
                  }}
                  className="font-semibold text-[#C8161D] underline underline-offset-2 hover:text-[#A81117]"
                >
                  0901234567
                </button>{' '}
                hoặc{' '}
                <button
                  type="button"
                  onClick={() => {
                    setPhoneInput('0912345678');
                    fetchPhoneHistory('0912345678');
                  }}
                  className="font-semibold text-[#C8161D] underline underline-offset-2 hover:text-[#A81117]"
                >
                  0912345678
                </button>
              </p>
            )}
            {phoneError && <p className="text-xs font-medium text-[#DC2626]">{phoneError}</p>}
          </form>

          {/* Phone Lookup Dashboard Results */}
          {searchedPhone && !isLoadingPhone && (
            <>
              {phoneResults.length === 0 ? (
                <div className="bg-white rounded-2xl border border-[#EAE0E0] p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-[#3A3030]">
                    Không tìm thấy phiếu nghiệm thu nào cho SĐT{' '}
                    <span className="tabular-nums">{searchedPhone}</span>.
                  </p>
                  <p className="text-xs text-[#7A6B6B]">
                    Kiểm tra lại số điện thoại đã nhập hoặc thực hiện chụp nghiệm thu mới.
                  </p>
                </div>
              ) : (
                <>
                  {/* Filter & Summary Card */}
                  <div className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] p-4 sm:p-5 space-y-4">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                      {/* Period Select */}
                      <div>
                        <label
                          htmlFor="lookup-period-select"
                          className="block text-sm font-bold text-[#1F1A1A] mb-1.5"
                        >
                          Đợt
                        </label>
                        <div className="relative">
                          <select
                            id="lookup-period-select"
                            value={selectedPeriod}
                            onChange={(e) => {
                              setSelectedPeriod(e.target.value);
                              setSelectedStatusFilter(null);
                            }}
                            className="posm-select w-full min-h-[46px] appearance-none pl-3.5 pr-10 py-2.5 rounded-xl border border-[#DFD5D5] bg-white text-sm font-medium text-[#1F1A1A] focus:outline-none focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/15"
                          >
                            <option value="ALL">Tất cả các đợt</option>
                            {availablePeriods.map((period) => (
                              <option key={period} value={period}>
                                {period}
                              </option>
                            ))}
                          </select>
                          <ChevronDown
                            className="w-4 h-4 text-[#6B5E5E] absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      {/* Search within results */}
                      <div>
                        <label
                          htmlFor="lookup-in-results"
                          className="block text-sm font-bold text-[#1F1A1A] mb-1.5"
                        >
                          Tìm trong kết quả
                        </label>
                        <input
                          id="lookup-in-results"
                          type="search"
                          value={resultQuery}
                          onChange={(e) => setResultQuery(e.target.value)}
                          placeholder="Tên, mã hoặc chương trình"
                          className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#DFD5D5] bg-white text-sm text-[#1F1A1A] placeholder:text-[#9A8C8C] focus:outline-none focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/15"
                        />
                      </div>
                    </div>

                    {/* Two KPI Stat Pills */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#FAF4F4] border border-[#F0E4E4]">
                        <span className="text-xs sm:text-sm font-medium text-[#6B5E5E]">
                          Tổng đại lý
                        </span>
                        <span className="text-base sm:text-lg font-extrabold text-[#C8161D] tabular-nums">
                          {kpiStats.uniqueDealers}
                        </span>
                      </div>
                      <div className="flex items-center justify-between px-4 py-2.5 rounded-xl bg-[#FAF4F4] border border-[#F0E4E4]">
                        <span className="text-xs sm:text-sm font-medium text-[#6B5E5E]">
                          Tổng phiếu
                        </span>
                        <span className="text-base sm:text-lg font-extrabold text-[#C8161D] tabular-nums">
                          {kpiStats.totalSubmissions}
                        </span>
                      </div>
                    </div>

                    {selectedPeriod === 'ALL' && (
                      <p className="text-xs text-[#7D6E6E]">
                        Tổng đại lý đếm mã duy nhất. Bộ lọc đếm từng đại lý trong mỗi đợt.
                      </p>
                    )}

                    {/* Status Filter Chips */}
                    {statusChipCounts.length > 0 && (
                      <div className="space-y-2">
                        <p className="text-xs font-medium text-[#6B5E5E]">
                          Lọc theo trạng thái phiếu mới nhất
                        </p>
                        <div className="flex flex-wrap gap-2">
                          {statusChipCounts.map(({ status, count }) => {
                            const style = STATUS_STYLES[status];
                            const isActive = selectedStatusFilter === status;
                            return (
                              <button
                                key={status}
                                type="button"
                                onClick={() =>
                                  setSelectedStatusFilter((prev) =>
                                    prev === status ? null : status
                                  )
                                }
                                aria-pressed={isActive}
                                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all ${
                                  isActive
                                    ? `${style.activeBg} ${style.text} ${style.activeBorder} ring-2 ring-[#C8161D]/20`
                                    : `${style.bg} ${style.text} border-transparent hover:${style.border}`
                                }`}
                              >
                                <span>{status}</span>
                                <span className="font-extrabold tabular-nums">{count}</span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Right-aligned retake CTA */}
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => onRetakeForDealer(null)}
                      className="inline-flex items-center justify-center gap-2 min-h-[42px] px-4 py-2 rounded-xl bg-white hover:bg-[#FFF5F5] border border-[#C8161D] text-[#C8161D] text-sm font-bold transition-colors"
                    >
                      <Camera className="w-4 h-4 shrink-0" aria-hidden="true" />
                      <span>Chụp nghiệm thu lại</span>
                    </button>
                  </div>

                  {/* Period-grouped dealer accordion cards */}
                  {phoneFinalGroups.length === 0 ? (
                    <div className="bg-white rounded-2xl border border-[#EAE0E0] p-6 text-center text-sm text-[#7A6B6B]">
                      Không có đại lý nào khớp với bộ lọc đang chọn.
                    </div>
                  ) : (
                    <div className="space-y-5">
                      {phoneFinalGroups.map((group) => (
                        <div key={group.period} className="space-y-2.5">
                          <h2 className="text-base font-extrabold text-[#1F1A1A] px-0.5">
                            {group.period}
                          </h2>

                          <div className="space-y-2.5">
                            {group.dealers.map((dealerEntry) => {
                              const isExpanded = Boolean(expandedKeys[dealerEntry.key]);
                              return (
                                <div
                                  key={dealerEntry.key}
                                  className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] overflow-hidden"
                                >
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (!isExpanded) warmPhoto(dealerEntry.latestSubmission);
                                      toggleExpand(dealerEntry.key);
                                    }}
                                    aria-expanded={isExpanded}
                                    className="w-full text-left px-4 sm:px-5 py-4 flex items-start justify-between gap-3 hover:bg-[#FDFBFB] transition-colors"
                                  >
                                    <div className="space-y-1.5 min-w-0">
                                      <p className="font-bold text-sm sm:text-base text-[#1F1A1A]">
                                        {dealerEntry.dealerName}
                                      </p>
                                      <p className="text-xs text-[#6B5E5E]">
                                        <span className="font-semibold tabular-nums">
                                          {dealerEntry.dealerCode}
                                        </span>{' '}
                                        {[dealerEntry.dealerProvince, dealerEntry.dealerDistrict].filter(Boolean).map(part => ' · ' + part)}
                                      </p>
                                      <p className="text-xs text-[#6B5E5E] tabular-nums">
                                        {dealerEntry.submissions.length} phiếu · Gần nhất{' '}
                                        {formatDateTimeVN(dealerEntry.latestSubmission.submittedAt)}
                                      </p>
                                      <div className="pt-0.5">
                                        <StatusBadge
                                          status={dealerEntry.latestSubmission.status}
                                        />
                                      </div>
                                    </div>

                                    <span className="mt-1 text-[#C8161D] shrink-0">
                                      {isExpanded ? (
                                        <ChevronUp className="w-5 h-5" aria-hidden="true" />
                                      ) : (
                                        <ChevronDown className="w-5 h-5" aria-hidden="true" />
                                      )}
                                    </span>
                                  </button>

                                  {isExpanded && (
                                    <div className="border-t border-[#F0E6E6] bg-[#FCF9F9]/50">
                                      <div className="px-4 sm:px-5 py-2 text-[11px] font-bold uppercase tracking-wider text-[#8C7B7B]">
                                        Các phiếu trong đợt
                                      </div>
                                      <ul className="divide-y divide-[#F3ECEC]">
                                        {dealerEntry.submissions.map((sub) => {
                                          const hasPhotos = sub.photoCount > 0;
                                          return (
                                            <li
                                              key={sub.id}
                                              className="px-4 sm:px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                            >
                                              <div className="space-y-0.5 min-w-0">
                                                <p className="text-sm font-medium text-[#2A2222] tabular-nums">
                                                  {formatDateTimeVN(sub.submittedAt)} · {sub.photoCount} ảnh
                                                </p>
                                                {sub.program && <p className="text-xs font-semibold text-[#C8161D]">{sub.program}</p>}
                                                {sub.note && (
                                                  <p className="text-xs text-[#6B5E5E]">
                                                    {sub.note}
                                                  </p>
                                                )}
                                                {sub.reviewNote && (
                                                  <p className="text-xs font-medium text-[#9A3412]">
                                                    Phản hồi: {sub.reviewNote}
                                                  </p>
                                                )}
                                              </div>
                                              <div className="flex items-center gap-2 shrink-0 self-start sm:self-center">
                                                {hasPhotos && (
                                                  <button
                                                    type="button"
                                                    onPointerEnter={() => warmPhoto(sub)}
                                                    onClick={() =>
                                                      onPreviewSubmissionPhotos(sub)
                                                    }
                                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white hover:bg-[#FFF5F5] border border-[#E6DADA] text-[#7A3538] text-xs font-semibold"
                                                  >
                                                    <ImageIcon className="w-3.5 h-3.5" />
                                                    <span>Xem ảnh</span>
                                                  </button>
                                                )}
                                                <StatusBadge status={sub.status} />
                                              </div>
                                            </li>
                                          );
                                        })}
                                      </ul>
                                    </div>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </div>
      )}
    </section>
  );
};
