import { useEffect, useRef, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { PosmSubmission } from '../types/posm';
import { fetchPreviews, isDemoMode } from '../services/posmApi';

type Handler = (thumbs: string[]) => void;
const queue = new Map<string, Set<Handler>>();
let scheduled = false;

// Most previews arrive with the list. Batch visible overflow rows and older local receipts.
async function flush() {
  const ids = [...queue.keys()].slice(0, 12);
  if (ids.length) {
    const rows = await fetchPreviews(ids).catch(() => []);
    for (const id of ids) {
      const thumbs = rows.find(row => row.id === id)?.thumbs ?? [];
      queue.get(id)?.forEach(show => show(thumbs));
      queue.delete(id);
    }
  }
  scheduled = queue.size > 0;
  if (scheduled) window.setTimeout(flush, 50);
}

function enqueue(id: string, show: Handler) {
  if (!queue.has(id)) queue.set(id, new Set());
  queue.get(id)!.add(show);
  if (!scheduled) {
    scheduled = true;
    window.setTimeout(flush, 50);
  }
}

export function PhotoStrip({ item, onOpen }: {
  item: PosmSubmission;
  onOpen: (item: PosmSubmission, index: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [extra, setExtra] = useState<string[]>();
  const thumbs = item.thumbs ?? extra;
  useEffect(() => {
    if (thumbs || item.isLocalOnly || isDemoMode() || !container.current) return;
    const show: Handler = data => setExtra(data);
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        enqueue(item.id, show);
      }
    }, { rootMargin: '160px' });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      const waiting = queue.get(item.id);
      waiting?.delete(show);
      if (waiting?.size === 0) queue.delete(item.id);
    };
  }, [item.id, item.isLocalOnly, thumbs]);

  return (
    <div ref={container} className="flex flex-wrap gap-2" aria-label="Ảnh thu nhỏ">
      {Array.from({length: Math.min(3, item.photoCount)}, (_, i) => (
        <button key={i} type="button" title="Xem ảnh gốc"
          aria-label={`Xem ảnh gốc ${i + 1} · ${item.dealerCode}`}
          onClick={() => onOpen({ ...item, thumbs }, i)}
          className="relative flex h-16 w-20 items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-stone-100 text-stone-500 hover:border-red-600 focus-visible:ring-2 focus-visible:ring-red-600">
          {thumbs?.[i] ? (
            <img loading="lazy" decoding="async" src={'data:image/jpeg;base64,' + thumbs[i]}
              alt={`Ảnh thu nhỏ ${i + 1}`} className="h-full w-full object-cover" />
          ) : <span className="flex flex-col items-center text-[10px] leading-tight"><ImageIcon className="h-4 w-4" />Mở ảnh</span>}
          <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/65 px-1.5 text-[10px] font-semibold text-white">
            {i + 1}/{item.photoCount}
          </span>
        </button>
      ))}
    </div>
  );
}
