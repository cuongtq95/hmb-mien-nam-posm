import { useEffect, useRef, useState } from 'react';
import { ImageIcon } from 'lucide-react';
import { PosmSubmission } from '../types/posm';
import { fetchPreviews, isDemoMode } from '../services/posmApi';

type Handler = (thumbs: string[]) => void;
type Job = { listeners: Set<Handler>; running: boolean; warm: boolean; retries: number };
const jobs = new Map<string, Job>();
const cache = new Map<string, { thumbs: string[]; until: number }>();
let active = 0;
let timer: number | undefined;

function cached(id: string) {
  const entry = cache.get(id);
  if (entry && entry.until > Date.now()) return entry.thumbs;
}

function schedule() {
  if (timer === undefined && active < 2) timer = window.setTimeout(flush, 20);
}

function enqueue(id: string, show?: Handler) {
  const hit = cached(id);
  if (hit) { show?.(hit); return; }
  let job = jobs.get(id);
  if (!job) {
    job = {listeners: new Set(), running: false, warm: false, retries: 0};
    jobs.set(id, job);
  }
  if (show) job.listeners.add(show);
  else job.warm = true;
  schedule();
  return () => {
    if (show) job.listeners.delete(show);
    if (!job.running && !job.warm && !job.listeners.size && jobs.get(id) === job) jobs.delete(id);
  };
}

// Keep in-flight downloads across tab switches. Prioritize mounted cards over speculative work.
async function flush() {
  timer = undefined;
  const waiting = [...jobs].filter(([,j]) => !j.running)
    .sort(([,a],[,b]) => b.listeners.size - a.listeners.size);
  // Drive reads previews serially. Never block the first visible receipt on the rest.
  const batch = waiting.slice(0, active ? 5 : 1);
  if (!batch.length) return;
  active++;
  batch.forEach(([,j]) => { j.running = true; });
  schedule();
  try {
    const rows = await fetchPreviews(batch.map(([id]) => id)).catch(() => []);
    for (const [id,job] of batch) {
      const data = rows.find(r => r.id === id)?.thumbs ?? [];
      if (data.some(Boolean)) {
        cache.delete(id);
        cache.set(id, {thumbs: data, until: Date.now() + 600000});
        if (cache.size > 120) cache.delete(cache.keys().next().value!);
      } else if (job.listeners.size && !job.retries && navigator.onLine) {
        job.retries++;
        job.running = false;
        continue;
      }
      jobs.delete(id);
      job.listeners.forEach(show => show(data));
    }
  } finally {
    active--;
    schedule();
  }
}

export function warmPreviews(ids: string[]) {
  if (isDemoMode() || !navigator.onLine || document.hidden) return;
  for (const id of ids) enqueue(id);
}

export function PhotoStrip({ item, onOpen }: {
  item: PosmSubmission;
  onOpen: (item: PosmSubmission, index: number) => void;
}) {
  const container = useRef<HTMLDivElement>(null);
  const [extra, setExtra] = useState<{id: string; data: string[]}>();
  const inline = item.thumbs?.some(Boolean) ? item.thumbs : undefined;
  const remote = !item.isLocalOnly && !isDemoMode();
  const thumbs = inline ?? (extra?.id === item.id ? extra.data : cached(item.id));
  useEffect(() => {
    if (inline || !remote || !container.current) return;
    const id = item.id;
    let unsubscribe: (() => void) | undefined;
    const load = () => {
      unsubscribe?.();
      unsubscribe = enqueue(id, data => setExtra({id, data}));
    };
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        observer.disconnect();
        load();
        window.addEventListener('online', load);
      }
    }, { rootMargin: '320px' });
    observer.observe(container.current);
    return () => {
      observer.disconnect();
      window.removeEventListener('online', load);
      unsubscribe?.();
    };
  }, [item.id, remote, inline]);

  return (
    <div ref={container} className="flex flex-wrap gap-2" aria-label="Ảnh thu nhỏ">
      {Array.from({length: Math.min(3, item.photoCount)}, (_, i) => (
        <button key={i} type="button" title="Xem ảnh gốc"
          aria-label={`Xem ảnh gốc ${i + 1} · ${item.dealerCode}`}
          onClick={() => onOpen({ ...item, thumbs }, i)}
          className="relative flex h-16 w-20 items-center justify-center overflow-hidden rounded-lg border border-stone-200 bg-stone-100 text-stone-500 hover:border-red-600 focus-visible:ring-2 focus-visible:ring-red-600">
          {thumbs?.[i] ? (
            <img decoding="async" src={'data:image/jpeg;base64,' + thumbs[i]}
              alt={`Ảnh thu nhỏ ${i + 1}`} className="h-full w-full object-cover" />
          ) : remote && !thumbs ? <span role="status" className="animate-pulse text-[10px]">Đang tải…</span> : <span className="flex flex-col items-center text-[10px] leading-tight"><ImageIcon className="h-4 w-4" />Mở ảnh</span>}
          <span className="absolute bottom-0 right-0 rounded-tl-md bg-black/65 px-1.5 text-[10px] font-semibold text-white">
            {i + 1}/{item.photoCount}
          </span>
        </button>
      ))}
    </div>
  );
}
