import { useEffect, useRef, useState } from 'react';
import { Download, X, Loader2, ZoomIn, ZoomOut } from 'lucide-react';
import { PosmSubmission } from '../types/posm';
import { loadPhotoDataUrl } from '../services/localStorageDb';
import { type ReportPhoto, fetchReportPhoto, forgetPhoto, isDemoMode } from '../services/posmApi';

interface PhotoLightboxModalProps {
  submission: PosmSubmission | null;
  startIndex: number;
  children?: React.ReactNode;
  onClose: () => void;
}

export function PhotoLightboxModal({ submission, startIndex, onClose, children }: PhotoLightboxModalProps) {
  if (!submission) return null;
  return <Gallery key={submission.id} item={submission} startIndex={startIndex} onClose={onClose}>{children}</Gallery>;
}

function Gallery({ item, startIndex, onClose, children }: { children?:React.ReactNode; item: PosmSubmission; startIndex: number; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cache = useRef(new Map<number, ReportPhoto>());
  const [index, setIndex] = useState(startIndex);
  const [zoom, setZoom] = useState(false);
  const [retry, setRetry] = useState(0);
  const [loaded, setLoaded] = useState<ReportPhoto>()
  const src=loaded?.src||''
  const [error, setError] = useState(false);
  const dealerName = item.dealerName.replace(/\s*\(demo\)\s*$/i, '').trim();
  const subtitle = [...new Set([item.program, item.period]
    .map(value => (value || '').normalize('NFC'))
    .map(value => value.replace(/\s+/g, ' ').trim()).filter(Boolean))].join(' · ');
  const touch=useRef<{x:number;y:number}|null>(null)
  const lastSwipe=useRef(0)
  const photo = item.photos[index];
  const info=[loaded?.note||item.note||('warning' in item?String(item.warning||''):''), (loaded?.photoNote||photo?.note) && 'Ảnh '+(index+1)+' · '+(loaded?.photoNote||photo?.note)].filter(Boolean).join(' · ')
  const count = Math.min(3, item.photoCount);

  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      node.close();
      document.body.style.overflow = previous;
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      const cached = cache.current.get(index);
      if (cached) return cached;
      if (photo?.localKey) {
        const data = await loadPhotoDataUrl(photo.localKey).catch(() => null);
        if (data) return {src:data};
      }
      if (photo?.url) return {src:photo.url};
      if (item.isLocalOnly || isDemoMode()) throw new Error('Ảnh không có trên máy.');
      return fetchReportPhoto(item.id, index);
    }
    load().then(data => {
      if (!active) return;
      cache.current.set(index, data);
      setLoaded(data);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => {
      active = false;
    };
  }, [item, photo, index, retry]);

  const select = (next: number) => {
    if (next < 0 || next >= count || next === index) return;
    setZoom(false);
    setError(false);
    setLoaded(undefined);
    setIndex(next);
  };

  return (
    <dialog ref={dialog} aria-label="Xem ảnh nghiệm thu"
      onCancel={e => { e.preventDefault(); onClose(); }}
      onKeyDown={e => {
        if(e.target instanceof HTMLTextAreaElement||e.target instanceof HTMLInputElement||e.metaKey||e.ctrlKey||e.altKey||e.nativeEvent.isComposing||e.repeat)return
        if(!e.repeat && ['d','t'].includes(e.key.toLowerCase())){
          const action=e.key.toLowerCase()==='d'?'approve':'reject'
          dialog.current?.querySelector<HTMLButtonElement>('[data-shortcut="'+action+'"]')?.click()
        }
        if (e.key === 'ArrowRight') select(index + 1);
        if (e.key === 'ArrowLeft') select(index - 1);
      }}
      onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      className="m-auto w-[96vw] max-w-5xl max-h-[96dvh] rounded-2xl bg-white backdrop:bg-black/80">
      <div className="flex flex-col h-[94dvh]">
        <div className="flex items-center gap-1 px-3 py-2 shrink-0">
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold line-clamp-2">{dealerName} <span className="whitespace-nowrap">({item.dealerCode})</span></h2>
            <p className="text-xs text-stone-600 line-clamp-2">{subtitle}</p>
          </div>
          {src&&!error&&<a href={src} download={item.id+'-'+(index+1)+'.jpg'} aria-label="Tải ảnh gốc" className="p-2.5"><Download size={19}/></a>}
          <button type="button" aria-label={zoom ? 'Thu nhỏ' : 'Phóng to'} className="p-3 disabled:opacity-40"
            disabled={!src || error} onClick={() => setZoom(!zoom)}>{zoom ? <ZoomOut /> : <ZoomIn />}</button>
          <button type="button" aria-label="Đóng xem ảnh" className="p-3" onClick={onClose}><X /></button>
        </div>
        {info&&<details key={index} className="group px-3 pb-2 text-xs text-stone-700 shrink-0 max-h-[16dvh] overflow-auto">
          <summary className="cursor-pointer truncate text-red-800 group-open:whitespace-pre-wrap group-open:break-words group-open:text-stone-700" title={info}>ⓘ {info}</summary>

        </details>}
        <div onTouchStart={e=>{
          const p=e.touches[0]
          touch.current=!zoom&&e.touches.length===1?{x:p.clientX,y:p.clientY}:null
        }} onTouchEnd={e=>{
          const start=touch.current
          touch.current=null
          if(!start||zoom)return
          const dx=e.changedTouches[0].clientX-start.x
          if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(e.changedTouches[0].clientY-start.y)*1.5){
            lastSwipe.current=Date.now()
            select(index+(dx<0?1:-1))
          }
        }} className="flex-1 overflow-auto overscroll-contain min-h-0 bg-stone-950 text-white">
          {error ? (
            <div className="text-center p-8 text-sm" role="alert">
              <p>Không tải được ảnh {index + 1}. Hãy kiểm tra kết nối hoặc liên hệ người quản lý phiếu.</p>
              <button type="button" className="mt-3 rounded-lg bg-red-700 px-4 py-2" onClick={() => {
                forgetPhoto(item.id, index);
                cache.current.delete(index);
                setError(false);
                setLoaded(undefined);
                setRetry(v => v + 1);
              }}>Thử lại</button>
            </div>
          ) : src ? (
            <img decoding="async" src={src} alt={`Ảnh nghiệm thu ${index + 1}`} onError={() => setError(true)}
              onClick={e=>{
                if(Date.now()-lastSwipe.current<350)return
                const image=e.currentTarget, box=image.parentElement!
                if(zoom){setZoom(false);return}
                const rect=image.getBoundingClientRect()
                const scale=Math.min(rect.width/image.naturalWidth,rect.height/image.naturalHeight)
                const x=.5+(e.clientX-rect.left-rect.width/2)/(image.naturalWidth*scale)
                const y=.5+(e.clientY-rect.top-rect.height/2)/(image.naturalHeight*scale)
                setZoom(true)
                requestAnimationFrame(()=>box.scrollTo(image.width*x-box.clientWidth/2,image.height*y-box.clientHeight/2))
              }}
              className={zoom ? 'w-[200%] max-w-none cursor-zoom-out' : 'w-full h-full object-contain cursor-zoom-in'} />
          ) : (
            <div role="status" className="relative flex h-full items-center justify-center text-sm">
              {item.thumbs?.[index] && (
                <img className="absolute inset-0 h-full w-full object-contain" alt="" src={'data:image/jpeg;base64,' + item.thumbs[index]} />
              )}
              <span className="relative flex items-center gap-2 rounded-full bg-black/75 px-4 py-2">
              <Loader2 className="animate-spin" /> Đang tải ảnh gốc {index + 1}…</span>
            </div>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 p-2 text-sm font-semibold">
          <button type="button" className="p-3 text-red-700 disabled:opacity-30" disabled={!index} onClick={() => select(index - 1)}>Ảnh trước</button>
          <span>Ảnh {index + 1}/{count}</span>
          <button type="button" className="p-3 text-red-700 disabled:opacity-30" disabled={index + 1 >= count} onClick={() => select(index + 1)}>Ảnh sau</button>
        </div>
        {children&&<div className="shrink-0 max-h-[38dvh] has-[textarea]:max-h-[54dvh] overflow-y-auto overscroll-contain scroll-pb-16 px-3 pb-3 space-y-2 text-sm">{children}</div>}

      </div>
    </dialog>
  );
}
