import { getLocalSubmissions, persistReviewUpdates } from '../services/localStorageDb';
import {Followup,newerSubmissions,Retake,useTeam} from './Field';
import { PhotoStrip } from './PhotoStrip';
import React, { useLayoutEffect, useEffect, useRef, useState } from 'react';
import { History, X, ExternalLink } from 'lucide-react';
import { Dealer,PosmSubmission } from '../types/posm';
import { fetchHistoryPage, isDemoMode, refreshStatuses } from '../services/posmApi';
import { normalizeText } from '../utils/format';
import { ReportHeading } from './ReportHeading';

interface LocalHistoryModalProps {
  dealers:Dealer[];
  retake:Retake;
  isOpen: boolean;
  submissions: PosmSubmission[];
  onClose: () => void;
  onInspectInLookup: (submission: PosmSubmission) => void;
  onPreviewPhotos: (submission: PosmSubmission, index: number) => void;
}

export const LocalHistoryModal: React.FC<LocalHistoryModalProps> = ({
  isOpen,
  submissions,
  onClose,
  onInspectInLookup,
  dealers,retake, onPreviewPhotos,
}) => {
  const [shared, setShared] = useState(!isDemoMode());
  const [items, setItems] = useState<PosmSubmission[]>([]);
  const indexed = React.useMemo(() => items.map(item => ({
    item, search: normalizeText(item.dealerCode + ' ' + item.dealerName),
  })), [items]);
  const [query, setQuery] = useState('');
  const [month, setMonth] = useState('');
  const [program, setProgram] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const lastRead = useRef({ time: 0, refresh: -1, local: submissions });
  const [next, setNext] = useState<number | null>(null);
  const [total, setTotal] = useState(0);
  const [moreError, setMoreError] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const generation = useRef(0);
  async function loadMore() {
    if (next == null || loadingMore) return;
    const current = generation.current;
    setMoreError(false);
    setLoadingMore(true);
    try {
      const page = await fetchHistoryPage(next, AbortSignal.timeout?.(25000));
      if (generation.current !== current) return;
      setItems(existing => [...new Map([...existing, ...page.rows].map(row => [row.id, row])).values()]);
      setNext(page.next);
      setTotal(page.total);
    } catch {
      if (generation.current === current) setMoreError(true);
    } finally {
      if (generation.current === current) setLoadingMore(false);
    }
  }
  const [refresh, setRefresh] = useState(0);
  const [localRows, setLocalRows] = useState(submissions);
  const [localLoading, setLocalLoading] = useState(false);
  const [localError, setLocalError] = useState(false);
  useEffect(() => {
    if (!isOpen) return;
    setLocalRows(getLocalSubmissions());
    setLocalError(false);
  }, [isOpen, submissions]);
  useEffect(() => {
    setLocalLoading(false);
    if (!isOpen || shared || isDemoMode()) return;
    let controller: AbortController | undefined;
    let active = true;
    let busy = false;
    const sync = async () => {
      if (busy || document.hidden) return;
      busy = true;
      setLocalLoading(true);
      const checkedAt = Date.now();
      controller = new AbortController();
      const timer = window.setTimeout(() => controller?.abort(), 25000);
      try {
        const local = getLocalSubmissions();
        const rows = await refreshStatuses(local, controller.signal);
        if (!active || controller.signal.aborted) return;
        const changes = rows.flatMap((row, i) => {
          const old = local[i];
          if (old.status === row.status && old.submittedAt === row.submittedAt && old.reviewNote === row.reviewNote) return [];
          return [{ ...row, statusCheckedAt: checkedAt }];
        });
        const latest = changes.length ? await persistReviewUpdates(changes) : local;
        if (active) {
          setLocalRows(latest);
          setLocalError(false);
        }
      } catch {
        if (active) setLocalError(true);
      } finally {
        window.clearTimeout(timer);
        busy = false;
        if (active) setLocalLoading(false);
      }
    };
    void sync();
    const poll = window.setInterval(sync, 45000);
    window.addEventListener('online', sync);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(poll);
      window.removeEventListener('online', sync);
    };
  }, [isOpen, shared, submissions, refresh]);

  useEffect(() => {
    if (!isOpen || !shared) return;
    const last = lastRead.current;
    if (last.local === submissions && last.refresh === refresh && Date.now() - last.time < 30000) {
      setLoading(false);
      return;
    }
    generation.current++;
    setLoadingMore(false);
    setMoreError(false);
    const controller = new AbortController();
    setLoading(true);
    setError('');
    const timer = window.setTimeout(() => controller.abort(), 25000);
    let active = true;
    fetchHistoryPage(0, controller.signal).then(({ rows, next, total }) => {
      if (active) {
        lastRead.current = { time: Date.now(), refresh, local: submissions };
        setItems(rows);
        setNext(next);
        setTotal(total);
      }
    }).catch(() => {
      if (active) setError('Không tải được lịch sử chung. Kiểm tra kết nối và chọn Tải lại.');
    }).finally(() => {
      window.clearTimeout(timer);
      if (active) setLoading(false);
    });
    return () => {
      active = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [isOpen, shared, refresh, submissions]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('dialog[open]')) onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, onClose]);

  useEffect(()=>{
    if(!isOpen || !shared || isDemoMode())return;
    const tick=setInterval(()=>{
      if(!document.hidden&&!loading&&!loadingMore&&items.length){
        const ids=new Set(items.map(r=>r.id))
        fetchHistoryPage(0).then(({rows})=>{
          const updates=new Map(rows.filter(r=>ids.has(r.id)).map(r=>[r.id,r]))
          setItems(prev=>prev.map(r=>updates.get(r.id)??r))
        }).catch(()=>{})
      }
    },45000)
    return ()=>clearInterval(tick)
  },[items,isOpen,shared,loading,loadingMore])
  const {area,rep,regional,controls}=useTeam(dealers,'posm:historyTeam',true)
  useLayoutEffect(() => {
    if (!isOpen) return;
    const { style } = document.body;
    const { position, top, width } = style;
    const y = window.scrollY;
    Object.assign(style, { position: 'fixed', top: -y + 'px', width: '100%' });
    return () => {
      Object.assign(style, { position, top, width });
      window.scrollTo(0, y);
    };
  }, [isOpen]);

  const newer=React.useMemo(()=>newerSubmissions(shared?items:[...items,...localRows]),[shared,items,localRows])
  if (!isOpen) return null;
  const codes=new Set(regional.filter(d=>!rep||d.repCode===rep).map(d=>d.code))
  const months = [...new Set(items.flatMap(row => row.publicMonths ?? []))]
    .sort((a,b) => (b.slice(3) + b.slice(0,2)).localeCompare(a.slice(3) + a.slice(0,2)));
  const programs = [...new Set(items.map(row => row.program).filter(Boolean))];
  const needle = normalizeText(query);
  const results = shared ? indexed.filter(({item: row, search}) =>
    (!area || codes.has(row.dealerCode)) && (!month || row.publicMonths?.includes(month)) && (!program || row.program === program)
    && (!needle || search.includes(needle))
  ).map(entry => entry.item) : localRows;
  const field = 'w-full min-w-0 min-h-11 rounded-xl border border-[#DFD5D5] bg-white px-3 text-base';

  return (
    <div
      className="posm-history fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="local-history-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white w-full max-w-2xl max-h-[86dvh] rounded-2xl border border-[#EAE0E0] shadow-xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 border-b border-[#EFE6E6] flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-[#C8161D]" aria-hidden="true" />
            <h2 id="local-history-title" className="text-base sm:text-lg font-bold text-[#1F1A1A]">
              Lịch sử nghiệm thu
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
        <div className="p-3 sm:p-5 min-h-0 overflow-y-auto overscroll-contain space-y-4">
          {!isDemoMode() && (
            <div className="flex items-center gap-2 text-sm font-semibold">
              <button type="button" aria-pressed={shared} className="rounded-xl px-3 py-2 aria-pressed:bg-red-50 aria-pressed:text-red-700" onClick={() => setShared(true)}>Tất cả</button>
              <button type="button" aria-pressed={!shared} className="rounded-xl px-3 py-2 aria-pressed:bg-red-50 aria-pressed:text-red-700" onClick={() => setShared(false)}>Máy này ({localRows.length})</button>
              {(shared || !isDemoMode()) && <button type="button" disabled={shared ? loading : localLoading}
                aria-busy={shared ? loading : localLoading}
                className="ml-auto text-red-700 py-2 disabled:opacity-60"
                onClick={() => setRefresh(n => n + 1)}>
                {(shared ? loading : localLoading) ? 'Đang tải…' : 'Tải lại'}
              </button>}
            </div>
          )}
          {shared && !loading && !error && (
            <div className="space-y-2">
              {controls}
              <input aria-label="Tìm trong lịch sử" placeholder="Tên hoặc mã đại lý" value={query} onChange={e => setQuery(e.target.value)} className={field} />
              <div className="grid gap-2 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
                <select className={field} aria-label="Chương trình trong lịch sử" value={program} onChange={e => setProgram(e.target.value)}>
                  <option value="">Tất cả chương trình</option>
                  {programs.map(name => <option key={name} value={name}>{name}</option>)}
                </select>
                <select className={field} aria-label="Tháng chụp trong lịch sử" value={month} onChange={e => setMonth(e.target.value)}>
                  <option value="">Tất cả tháng</option>
                  {months.map(m => <option key={m} value={m}>{m}</option>)}
                </select>
              </div>
              <p className="text-sm text-[#6B5E5E]">{results.length} phiếu · Từ mọi thiết bị</p>
              {next != null && <p className="text-xs text-stone-600">Đang lọc trong {items.length}/{total} phiếu đã tải.</p>}
            </div>
          )}
          {!shared && localError && <p role="status" className="text-xs text-amber-800">Chưa cập nhật được trạng thái. Đang hiển thị dữ liệu đã lưu.</p>}
          {shared && loading ? <p role="status">Đang tải lịch sử…</p> :
           shared && error ? <p role="alert">{error}</p> :
           results.length === 0 ? (
            <div className="rounded-xl bg-[#FAF7F7] border border-[#EFE6E6] px-4 py-8 text-center text-sm text-[#7A6B6B]">
              {shared ? 'Không có phiếu phù hợp.' : 'Chưa có lượt gửi nào trong trình duyệt này.'}
            </div>
          ) : (
            <ul className="space-y-3">
              {results.map((item) => {
                const hasPhotos = item.photoCount > 0;
                return (
                  <li
                    key={item.id}
                    style={{ contentVisibility: 'auto', containIntrinsicSize: 'auto 148px' }}
                    className="rounded-xl border border-[#EAE0E0] bg-[#FCF9F9] p-3.5 space-y-2"
                  >
                    <p className="font-bold text-sm break-words">{item.dealerName} <span className="text-red-700">({item.dealerCode})</span></p>
                    {item.program && <p className="text-xs text-stone-600">{item.program}</p>}
                    <ReportHeading item={item} />

                    <Followup newer={newer(item)} row={item} retake={retake}/>
                    {item.note && (
                      <p className="text-xs text-[#5E5050] line-clamp-2">{item.note}</p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      {hasPhotos && (
                        <PhotoStrip item={item} onOpen={onPreviewPhotos} />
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
          {shared && !loading && !error && next != null && (
            <button type="button" onClick={loadMore} disabled={loadingMore}
              className="rounded-xl border border-red-200 py-3 w-full text-red-700 font-semibold text-sm">
              {loadingMore ? 'Đang tải…' : moreError ? 'Thử tải thêm lần nữa' : 'Tải thêm phiếu'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
