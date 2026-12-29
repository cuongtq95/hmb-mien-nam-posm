import { DealerList, useReports, outcome } from './Field';
import React from 'react';
import { Store, User, RefreshCw, Camera, Images, ArrowRight, Check, Info } from 'lucide-react';
import { Dealer } from '../types/posm';
import { DealerCombobox } from './DealerCombobox';
import { isValidVietnamPhone } from '../utils/format';

interface AcceptanceFormProps {
  progress:ReturnType<typeof useReports>;
  product:string;
  minimum:number;
  guide?:string;
  returning:boolean;
  demoMode:boolean;
  dealers: Dealer[];
  refreshing: boolean;
  catalogNotice: string;
  isLoadingDealers: boolean;
  dealerError: string | null;
  selectedDealer: Dealer | null;
  tdvName: string;
  tdvPhone: string;
  note: string;
  period: string;
  program: string;
  programs: string[];
  onChangeProgram: (program: string) => void;
  onSelectDealer: (dealer: Dealer | null) => void;
  onReloadDealers: () => void;
  onChangeTdvName: (value: string) => void;
  onChangeTdvPhone: (value: string) => void;
  onChangeNote: (value: string) => void;
  photoCount: number;
  onDiscardPhotos: () => void;
  onContinue: () => void;
}

export const AcceptanceForm: React.FC<AcceptanceFormProps> = ({
  dealers, demoMode, progress, product, minimum, guide, returning,
  refreshing, catalogNotice,
  isLoadingDealers,
  dealerError,
  selectedDealer,
  tdvName,
  tdvPhone,
  note,
  period,
  program,
  programs,
  onChangeProgram,
  onSelectDealer,
  onReloadDealers,
  onChangeTdvName,
  onChangeTdvPhone,
  onChangeNote,
  photoCount,
  onDiscardPhotos,
  onContinue,
}) => {

  const current=selectedDealer && program && progress.rows?.find(r=>r.program===program && r.dealerCode===selectedDealer.code)
  const status=outcome(current?current.status:undefined)
  const [expanded,expand]=React.useState(!returning)
  const isNameValid = tdvName.trim().length >= 2;
  const isPhoneValid = isValidVietnamPhone(tdvPhone);
  const hasPhotos = photoCount > 0;
  const ActionIcon = hasPhotos ? Images : Camera;
  const dealerActive = !selectedDealer || dealers.some(d => d.code === selectedDealer.code && d.name === selectedDealer.name && (demoMode || (!!d.repCode && d.repCode===selectedDealer.repCode && d.repName===tdvName && d.region===selectedDealer.region)));
  const canContinue = Boolean(programs.includes(program) && dealerActive && selectedDealer && isNameValid && isPhoneValid);

  return (
    <section aria-labelledby="acceptance-heading" className="space-y-2 sm:space-y-4 max-sm:pb-[calc(5rem+env(safe-area-inset-bottom))]">
      <div className="flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <h1
          id="acceptance-heading"
          className="text-2xl sm:text-[28px] font-extrabold text-[#1F1A1A] tracking-tight"
        >
          Thông tin nghiệm thu
        </h1>
        <span className="text-xs font-medium sm:font-semibold sm:bg-white sm:border sm:border-[#EAE0E0] sm:px-2.5 sm:py-1 rounded-lg">
          <span className="hidden sm:inline">Đợt hiện tại: </span><span className="text-[#1F1A1A]">{period}</span>
        </span>
      </div>

      <div className="rounded-2xl border border-[#EAE0E0] bg-white p-3.5 sm:p-5">
        <label htmlFor="program-select" className="block mb-2 text-base font-bold">
          Chương trình cần chụp <span className="text-[#C8161D]">*</span>
        </label>
        <select
          id="program-select"
          required
          value={hasPhotos || programs.includes(program) ? program : ''}
          disabled={hasPhotos || isLoadingDealers || !programs.length}
          onChange={event => onChangeProgram(event.target.value)}
          className="w-full min-h-12 rounded-xl border border-[#DFD5D5] pl-2 pr-1 bg-white text-base focus:ring-2 focus:ring-[#C8161D]/20 focus:border-[#C8161D] disabled:bg-[#FAF7F7] disabled:opacity-100"
        >
          <option value="" disabled>{isLoadingDealers ? 'Đang tải…' : 'Chọn chương trình'}</option>
          {hasPhotos && !programs.includes(program) && <option value={program}>{program}</option>}
          {programs.map(name => <option key={name} value={name}>{name}</option>)}
        </select>
        {program&&(product||minimum>1)&&<p className="mt-2 text-xs font-semibold text-red-800">{[product,minimum>1?'Tối thiểu '+minimum+' ảnh':''].filter(Boolean).join(' · ')}</p>}
        {guide&&<p className="mt-2 text-sm whitespace-pre-line text-stone-700"><strong>Yêu cầu chụp</strong> · {guide}</p>}
        {!isLoadingDealers && !dealerError && !programs.length && (
          <p role="status" className="mt-2 text-sm text-[#6B5E5E]">Chưa có chương trình. Vui lòng liên hệ quản lý.</p>
        )}
        {hasPhotos && !programs.includes(program) && (
          <p role="alert" className="mt-2 text-sm text-red-700">Chương trình đã ngừng nhận ảnh. Hãy bỏ ảnh trước khi chọn chương trình khác.</p>
        )}
      </div>

      {/* 2-column form cards on desktop, vertical stack on mobile */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 sm:gap-4 items-start">
        {/* Card 1: Dealer Selection */}
        <div className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] p-3 sm:p-5 space-y-2 sm:space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="w-8 h-8 rounded-xl bg-[#FFF5F5] border border-[#F6D4D6] flex items-center justify-center text-[#C8161D]">
                <Store className="w-4 h-4" aria-hidden="true" />
              </span>
              <h2 className="text-base font-bold text-[#1F1A1A]">Đại lý</h2>
            </div>

            <button
              type="button"
              onClick={onReloadDealers}
              disabled={refreshing}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#C8161D] hover:text-[#A81117] disabled:opacity-50 px-2 py-1 min-h-10 rounded-lg hover:bg-[#FFF5F5] transition-colors"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{refreshing ? 'Đang cập nhật…' : 'Tải lại danh sách'}</span>
            </button>
          </div>

          {catalogNotice&&!refreshing&&<p role="status" className="text-xs font-medium text-emerald-800">{catalogNotice}</p>}
          {!isLoadingDealers && (!dealerActive || (program && !programs.includes(program))) && (
            <p role="alert" className="text-sm text-red-700">Danh sách đã thay đổi. Vui lòng chọn lại chương trình hoặc đại lý.</p>
          )}
          {dealerError && (
            <div className="rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-3 py-2.5 text-xs text-[#991B1B]">
              {dealerError}
            </div>
          )}

          {!dealerError && !isLoadingDealers && !dealers.length && (
            <p role="status" className="text-sm text-[#6B5E5E]">
              Chưa có đại lý. Quản lý cần nhập danh sách vào tab DaiLy trên Google Sheets, sau đó bạn chọn Tải lại danh sách.
            </p>
          )}
          {!selectedDealer ? (
            <>
            {!demoMode&&<DealerList progress={progress} dealers={dealers} loadingCatalog={isLoadingDealers} onRepChange={onChangeTdvName} program={program} onSelect={onSelectDealer}/>}
            <DealerCombobox
              id="accept-dealer-search"
              label="Hoặc tìm khách hàng trực tiếp"
              required
              placeholder="Tên, mã KH hoặc SĐT đầy đủ"
              dealers={dealers}
              isLoading={isLoadingDealers}
              onSelect={(dealer) => onSelectDealer(dealer)}
            /></>
          ) : (
            <div className="rounded-xl bg-[#FFF8F8] border border-[#F4C7C9] p-3.5 space-y-3">
              <div className="flex items-start gap-2.5">
                <span className="mt-0.5 w-8 h-8 rounded-lg bg-[#C8161D] text-white flex items-center justify-center shrink-0">
                  <Store className="w-4 h-4" aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="inline-flex items-center gap-1 text-xs font-bold text-[#B8141B] bg-white border border-[#F4C7C9] px-2 py-0.5 rounded-md tabular-nums">
                    <Check className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{selectedDealer.code}</span>
                  </div>
                  <p className="font-bold text-[#1F1A1A] text-sm sm:text-base leading-snug">
                    {selectedDealer.name}
                  </p>
                  <p className="text-xs font-medium text-[#6B5E5E]">
                    {selectedDealer.province} · {selectedDealer.district}
                  </p>
                  <p className="text-xs text-[#7D6E6E] leading-relaxed">
                    {selectedDealer.address}
                    {!demoMode&&<strong className="block text-sm text-red-800 mt-2">Phân công cố định · <span className={/\d$/.test(selectedDealer.region || '') ? 'whitespace-nowrap' : 'text-balance'}>{selectedDealer.region}</span><br/>{selectedDealer.repName || 'Chưa có TDV'} · {selectedDealer.repCode}</strong>}
                  </p>
                </div>
              </div>

              {program&&!demoMode&&<p role="status" className={'rounded-lg p-2 text-sm font-medium '+(status==='Cần chụp lại'?'bg-red-100 text-red-900':status==='Đạt'?'bg-emerald-50 text-emerald-900':'bg-white text-stone-700')}>
                {progress.error||(!progress.rows?(navigator.onLine?'Đang kiểm tra phiếu…':'Chưa kiểm tra được khi ngoại tuyến.'):
                  status==='Đạt'?'Điểm bán này đã có phiếu Đạt trong chương trình đang chọn.':
                  status==='Cần chụp lại'?((current&&current.status==='Cần bổ sung'?'Cần bổ sung: ':'Cần chụp lại: ')+(current&&current.reviewNote||'Liên hệ quản lý để biết lý do.')):
                  status==='Chờ duyệt'?'Đã gửi phiếu, đang chờ duyệt.':'Chưa chụp trong chương trình này.')}
              </p>}
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => onSelectDealer(null)}
                  className="inline-flex items-center justify-center min-h-[38px] px-3.5 py-1.5 rounded-xl bg-white hover:bg-[#FFF0F0] border border-[#C8161D] text-[#C8161D] text-xs font-semibold transition-colors"
                >
                  Đổi đại lý
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Card 2: TDV Information */}
        <div className="bg-white rounded-2xl border border-[#EAE0E0] shadow-[0_1px_3px_rgba(24,16,16,0.04)] p-3 sm:p-5 space-y-2 sm:space-y-4">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-xl bg-[#FFF5F5] border border-[#F6D4D6] flex items-center justify-center text-[#C8161D]">
              <User className="w-4 h-4" aria-hidden="true" />
            </span>
            <h2 className="text-base font-bold text-[#1F1A1A]">Thông tin TDV</h2>
          </div>

          <div className="space-y-2 sm:space-y-3.5">
            <div>
              <label
                htmlFor="tdv-name-input"
                className="block text-sm font-semibold text-[#2A2222] mb-1.5"
              >
                Họ tên TDV{demoMode&&!hasPhotos&&<span className="text-[#C8161D] ml-0.5">*</span>}
              </label>
              <input
                id="tdv-name-input"
                readOnly={hasPhotos||!demoMode}
                aria-describedby={demoMode ? undefined : "tdv-name-hint"}
                type="text"
                autoComplete="name"
                value={tdvName}
                onChange={(e) => onChangeTdvName(e.target.value)}
                placeholder={demoMode?"Nhập họ tên TDV":"Chưa chọn TDV"}
                className="read-only:bg-stone-50 read-only:text-stone-600 read-only:focus:border-[#DFD5D5] read-only:focus:ring-0 w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border border-[#DFD5D5] bg-white text-sm text-[#1F1A1A] focus:outline-none focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/15 transition-all"
              />
              {!demoMode&&<p id="tdv-name-hint" className="mt-1 text-xs text-stone-500">Tự điền khi chọn TDV hoặc đại lý.</p>}
            </div>

            <div>
              <label
                htmlFor="tdv-phone-input"
                className="block text-sm font-semibold text-[#2A2222] mb-1.5"
              >
                Số điện thoại<span className="text-[#C8161D] ml-0.5">*</span>
              </label>
              <input
                id="tdv-phone-input"
                readOnly={hasPhotos}
                type="tel"
                inputMode="numeric"
                autoComplete="tel"
                value={tdvPhone}
                onChange={(e) => onChangeTdvPhone(e.target.value)}
                placeholder="Ví dụ 0901234567"
                className={`read-only:bg-stone-50 read-only:text-stone-600 read-only:focus:border-[#DFD5D5] read-only:focus:ring-0 w-full min-h-[46px] px-3.5 py-2.5 rounded-xl border bg-white text-sm text-[#1F1A1A] focus:outline-none focus:ring-2 transition-all tabular-nums ${
                  tdvPhone.trim().length > 0 && !isPhoneValid
                    ? 'border-[#DC2626] focus:border-[#DC2626] focus:ring-[#DC2626]/15'
                    : 'border-[#DFD5D5] focus:border-[#C8161D] focus:ring-[#C8161D]/15'
                }`}
              />
              {tdvPhone.trim().length > 0 && !isPhoneValid && (
                <p className="mt-1 text-xs text-[#DC2626] font-medium">
                  Nhập số điện thoại di động Việt Nam gồm 10 chữ số (bắt đầu bằng 03, 05, 07, 08 hoặc 09).
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="tdv-note-input"
                className="block text-sm font-semibold text-[#2A2222] mb-1.5"
              >
                Ghi chú chung <span className="font-normal text-[#7A6B6B]">(không bắt buộc)</span>
              </label>
              <textarea
                id="tdv-note-input"
                readOnly={hasPhotos}
                rows={1}
                value={note}
                onChange={(e) => onChangeNote(e.target.value)}
                placeholder="Ví dụ đã đặt standee trước cửa"
                className="read-only:bg-stone-50 read-only:text-stone-600 read-only:focus:border-[#DFD5D5] read-only:focus:ring-0 w-full px-3.5 py-2.5 rounded-xl border border-[#DFD5D5] bg-white text-sm text-[#1F1A1A] focus:outline-none focus:border-[#C8161D] focus:ring-2 focus:ring-[#C8161D]/15 transition-all resize-y"
              />
            </div>
          </div>
        </div>
      </div>

      {hasPhotos ? (
        <div className="rounded-2xl border border-[#EAE0E0] bg-white p-4 text-sm text-[#4F4343]">
          <p>Chương trình, thông tin đại lý, TDV và ghi chú chung đã được in trên ảnh. Muốn sửa, bạn cần chụp lại.</p>
          <button
            type="button"
            onClick={onDiscardPhotos}
            className="mt-1 min-h-11 font-bold text-[#C8161D] hover:underline"
          >
            Bỏ ảnh và sửa thông tin
          </button>
        </div>
      ) : null}
      <div className="rounded-xl border border-[#EAE0E0] bg-white px-3">
        <button type="button" aria-expanded={expanded} aria-controls="capture-rules" onClick={()=>expand(!expanded)} className="flex items-center gap-2 min-h-11 w-full text-sm font-semibold">
          <Info size={16} className="text-red-700"/>Quy định chụp &amp; GPS <span className="ml-auto">{expanded?'▴':'▾'}</span>
        </button>
        <div id="capture-rules" hidden={!expanded} className="text-sm text-stone-700 space-y-2 pb-3 max-w-[62ch]">
          <p>Gửi {minimum===3?3:minimum+' đến 3'} ảnh rõ POSM và tên cửa hàng. Chụp thêm bảng hiệu nếu cần.</p>
          <p>GPS ≤ 50 m được chụp ngay. Trên 50 đến 150 m, đợi 5 giây và chụp rõ bảng hiệu. Khi có mạng, Google Maps nhận tọa độ để ước tính địa chỉ.</p>
          <p className="text-amber-900">Ai cũng có thể tra bằng SĐT TDV và xem ảnh, tên, SĐT, vị trí, địa chỉ, ghi chú chung và ghi chú từng ảnh.</p>
        </div>
      </div>
      <div className="space-y-1 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:z-20 max-sm:bg-white max-sm:border-t max-sm:border-stone-200 max-sm:px-3 max-sm:pt-2 max-sm:pb-[max(.5rem,env(safe-area-inset-bottom))] max-sm:space-y-0">

        <button
          type="button"
          onClick={onContinue}
          disabled={!canContinue}
          className={`w-full min-h-[52px] px-5 py-3.5 rounded-2xl font-bold text-sm sm:text-base flex items-center justify-center gap-2 transition-all ${
            canContinue
              ? 'bg-[#C8161D] hover:bg-[#A81117] text-white shadow-sm active:scale-[0.99]'
              : 'bg-[#E7D4D5] text-[#635151] cursor-not-allowed'
          }`}
        >
          <ActionIcon className="w-5 h-5 shrink-0" aria-hidden="true" />
          <span>{hasPhotos ? `Xem lại ${photoCount} ảnh đã chụp` : 'Mở Camera chụp nghiệm thu'}</span>
          <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
        </button>

        {!canContinue && (
          <p className="hidden sm:block text-center text-xs text-muted">
            Chọn chương trình và khách hàng, sau đó nhập SĐT TDV hợp lệ để mở camera.
          </p>
        )}
      </div>
    </section>
  );
};
