import { GpsCoords, Dealer, PosmSubmission, SubmitPosmPayload } from '../types/posm';
import {
  getLocalSubmissions,
  finishDraft, deleteDraft,
} from './localStorageDb';
import { normalizeLookupPhone, sanitizePhone } from '../utils/format';

const APPS_SCRIPT_URL = (import.meta.env.VITE_APPS_SCRIPT_URL as string | undefined)?.trim() || '';

export class PosmApiError extends Error {
  constructor(message: string, readonly expired: boolean) { super(message); }
}

export async function request(payload: Record<string, unknown>, signal?: AbortSignal) {
  if (isDemoMode()) throw new Error('Chức năng này cần kết nối máy chủ POSM.');
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    credentials: 'omit',
    signal,
    body: JSON.stringify(payload),
  });
  if (!response.ok) throw new Error(`Không kết nối được POSM (HTTP ${response.status}).`);
  const result = await response.json();
  if (result.ok !== true) throw new PosmApiError(result.error || 'Không xử lý được yêu cầu.', result.expired === true);
  return result;
}

export async function resolvePhotoAddress(location: GpsCoords, capturedAt: string, signal: AbortSignal) {
  if (isDemoMode()) return 'Bản thử ngoại tuyến, không có địa chỉ';
  const result = await request({ action: 'photoAddress', location, capturedAt }, signal);
  if (typeof result.address !== 'string' || !result.address.trim()) throw new Error('Chưa có địa chỉ.');
  return result.address.trim();
}

export async function refreshStatuses(local: PosmSubmission[], signal?: AbortSignal): Promise<PosmSubmission[]> {
  if (!local.length) return [];
  // Older submissions used the first private Drive file ID as a reference.
  const receipts = local.map(item => ({ id: item.id, receipt: item.receipt || item.photos[0]?.id }));
  const { statuses } = await request({ action: 'statuses', receipts }, signal);
  if (!Array.isArray(statuses)) throw new Error('Không cập nhật được trạng thái.');
  return local.map(item => {
    const update = statuses.find(row => row.id === item.id);
    return update ? { ...item, submittedAt: update.submittedAt || item.submittedAt, status: update.status, reviewNote: update.reviewNote } : item;
  });
}

export function isDemoMode(): boolean {
  return APPS_SCRIPT_URL.length === 0;
}

export function getApiEndpoint(): string {
  return APPS_SCRIPT_URL;
}

function mergeSubmissions(remoteList: PosmSubmission[], localList: PosmSubmission[]): PosmSubmission[] {
  const byId = new Map<string, PosmSubmission>();
  for (const item of remoteList) {
    byId.set(item.id, item);
  }
  for (const local of localList) {
    if (!byId.has(local.id)) {
      byId.set(local.id, local);
    }
  }
  return Array.from(byId.values()).sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );
}

type Catalog = { guides?: {name:string;guide:string;kind?:string;brand?:string;minPhotos?:number}[]; dealers: Dealer[]; programs: string[] };
const catalogKey = 'posm:catalog:v3:' + APPS_SCRIPT_URL;
let pendingCatalog: Promise<Catalog> | undefined;

export function savedCatalog(): Catalog | null {
  if (isDemoMode()) return null;
  try {
    const saved = JSON.parse(localStorage.getItem(catalogKey) || 'null');
    if (saved && (!navigator.onLine || Date.now() - saved.time < 86400000) &&
        Array.isArray(saved.dealers) && saved.dealers.every((d: Dealer) => typeof d?.code === 'string' && typeof d?.name === 'string') &&
        Array.isArray(saved.programs) && saved.programs.every((p: unknown) => typeof p === 'string')) return saved;
  } catch { /* Storage may be unavailable in private browsing. */ }
  return null;
}

export function fetchCatalog(refresh = false) {
  if (refresh || !pendingCatalog) {
    let timer: number;
    const timeout = new Promise<never>((_, reject) => {
      timer = window.setTimeout(() => reject(new Error('Tải danh sách quá lâu. Vui lòng thử lại.')), 24000);
    });
    const current: Promise<Catalog> = Promise.race([loadCatalog(refresh), timeout]).then(catalog => {
      if (current === pendingCatalog && !isDemoMode()) {
        try { localStorage.setItem(catalogKey, JSON.stringify({ time: Date.now(), ...catalog })); }
        catch { /* Storage is optional. */ }
      }
      return catalog;
    }).finally(() => {
      window.clearTimeout(timer);
      if (current === pendingCatalog) pendingCatalog = undefined;
    });
    pendingCatalog = current;
  }
  return pendingCatalog;
}

async function loadCatalog(refresh: boolean): Promise<Catalog> {
  if (isDemoMode()) {
    const { SAMPLE_DEALERS } = await import('../data/sampleData');
    return { dealers: SAMPLE_DEALERS, programs: ["Trưng bày kệ POSM (mẫu)","Lắp đặt bảng hiệu (mẫu)","Trưng bày standee (mẫu)"] };
  }

  // The HTML starts this read while the main bundle is still downloading.
  const page = window as Window & { posmCatalog?: Promise<Response | null> };
  const startup = refresh ? undefined : page.posmCatalog;
  delete page.posmCatalog;
  const response = await startup;
  if (startup && !response?.ok) throw new Error('Không kết nối được danh sách đại lý. Vui lòng tải lại.');
  const json = response ? await response.json() : await request({ action: 'dealers', refresh }, AbortSignal.timeout?.(22000));
  if (json.ok === false || !Array.isArray(json.dealers)) {
    throw new Error(json.error || 'Dữ liệu danh sách đại lý trả về không hợp lệ.');
  }
  if (!Array.isArray(json.programs)) throw new Error('Không tải được danh sách chương trình.');
  return { guides:json.guides, dealers: json.dealers, programs: json.programs };
}

// No persistent copies of other users' images. Share one request per photo across dialogs.
export type ReportPhoto = {src:string;note?:string;photoNote?:string}
const images = new Map<string, ReportPhoto & {expires:number}>();
const pendingImages = new Map<string, Promise<ReportPhoto>>();

export function forgetPhoto(id: string, index: number) {
  images.delete(id + ':' + index);
}

export function fetchReportPhoto(id: string, index: number): Promise<ReportPhoto> {
  const key = id + ':' + index;
  const cached = images.get(key);
  images.delete(key);
  if (cached && cached.expires > Date.now()) {
    images.set(key, cached);
    return Promise.resolve(cached);
  }
  const pending = pendingImages.get(key);
  if (pending) return pending;
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 30000);
  const task = downloadPhoto(id, index, controller.signal).then(photo => {
    images.set(key, { ...photo, expires: Date.now() + 300000 });
    let size = 0;
    for (const [k, entry] of [...images].reverse()) {
      size += entry.src.length;
      if (size > 10000000 || entry.expires <= Date.now()) images.delete(k);
    }
    return photo;
  }).finally(() => {
    window.clearTimeout(timer);
    pendingImages.delete(key);
  });
  pendingImages.set(key, task);
  return task;
}

export async function fetchPreviews(ids: string[]): Promise<{ id: string; thumbs: string[] }[]> {
  const result = await request({ action: 'previews', ids }, AbortSignal.timeout?.(20000));
  return result.items;
}

async function downloadPhoto(id: string, index: number, signal: AbortSignal): Promise<ReportPhoto> {
  const result = await request({ action: 'publicPhoto', id, index }, signal);
  if (typeof result.jpeg !== 'string' || !result.jpeg.startsWith('/9j/')) {
    throw new Error('Ảnh không hợp lệ.');
  }
  return {src:'data:image/jpeg;base64,' + result.jpeg, note:result.note, photoNote:result.photoNote};
}

type PublicRow = Pick<PosmSubmission, 'id' | 'dealerCode' | 'dealerName' | 'program' | 'status' | 'photoCount'> & {
  reviewNote?: string;
  months: string[];
  thumbs?: string[];
  submittedAt?: string;
  period?: string;
};

export async function fetchHistoryPage(offset: number, signal?: AbortSignal) {
  const result = await request({ action: 'publicHistory', offset }, signal);
  return {
    rows: readPublicRows(result),
    next: typeof result.nextOffset === 'number' ? result.nextOffset as number : null,
    total: Number(result.total ?? result.items.length),
  };
}

export async function fetchPublicHistory(dealerCode?: string, signal?: AbortSignal): Promise<PosmSubmission[]> {
  const result = await request({ action: 'publicHistory', dealerCode }, signal);
  return readPublicRows(result);
}

function readPublicRows(result: { items: PublicRow[] }): PosmSubmission[] {
  if (!Array.isArray(result.items)) throw new Error('Không tải được lịch sử chung.');
  return result.items.map((row: PublicRow) => ({
    reviewNote: row.reviewNote, id: row.id, dealerCode: row.dealerCode, dealerName: row.dealerName,
    program: row.program, photoCount: row.photoCount, status: row.status,
    thumbs: row.thumbs, publicMonths: row.months, period: row.period || (row.months.length ? 'Tháng ' + row.months.join(' · ') : 'Chưa rõ tháng'),
    photos: [], note: '', tdvPhone: '', tdvName: '', submittedAt: row.submittedAt || '',
    dealerProvince: '', dealerDistrict: '', dealerAddress: '',
  }));
}

export async function lookupSubmissionsByDealer(dealerCode: string): Promise<PosmSubmission[]> {
  const normalizedCode = dealerCode.trim().toUpperCase();
  const localMatches = getLocalSubmissions().filter(
    (s) => s.dealerCode.trim().toUpperCase() === normalizedCode
  );

  if (isDemoMode()) {
    const { SAMPLE_SUBMISSIONS } = await import('../data/sampleData');
    const sampleMatches = SAMPLE_SUBMISSIONS.filter(
      (s) => s.dealerCode.trim().toUpperCase() === normalizedCode
    );
    return mergeSubmissions(sampleMatches, localMatches);
  }

  const [shared, local] = await Promise.all([
    fetchPublicHistory(normalizedCode),
    refreshStatuses(localMatches).catch(() => localMatches),
  ]);
  return mergeHistory(shared, local);
}

function mergeHistory(shared: PosmSubmission[], local: PosmSubmission[]) {
  const own = new Map(local.map(item => [item.id, item]));
  const combined = shared.map(row => {
    const item = own.get(row.id);
    if (!item) return row;
    own.delete(row.id);
    return { ...item, submittedAt: row.submittedAt || item.submittedAt, thumbs: row.thumbs ?? item.thumbs, status: row.status,
      reviewNote: row.reviewNote ?? item.reviewNote, period: row.period || item.period,
      publicMonths: row.publicMonths ?? item.publicMonths };
  });
  return [...own.values(), ...combined];
}

export async function lookupSubmissionsByPhone(phone: string): Promise<PosmSubmission[]> {
  const cleanPhone = normalizeLookupPhone(phone);
  if (!cleanPhone) throw new Error('Nhập đầy đủ số điện thoại TDV.');
  const localMatches = getLocalSubmissions().filter(
    (s) => sanitizePhone(s.tdvPhone) === cleanPhone
  );

  if (isDemoMode()) {
    const { SAMPLE_SUBMISSIONS } = await import('../data/sampleData');
    const sampleMatches = SAMPLE_SUBMISSIONS.filter(
      (s) => sanitizePhone(s.tdvPhone) === cleanPhone
    );
    return mergeSubmissions(sampleMatches, localMatches);
  }

  const [result, local] = await Promise.all([
    request({ action: 'lookupByPhone', phone: cleanPhone }),
    refreshStatuses(localMatches).catch(() => localMatches),
  ]);
  return mergeHistory(readPublicRows(result), local);
}

export async function submitPosmReport(payload: SubmitPosmPayload): Promise<PosmSubmission> {
  const submittedAt = new Date().toISOString();
  const id = payload.id;
  const photoRefs = payload.photos.map((photo, idx) => ({
    id: photo.id,
    note: photo.note.trim() || undefined,
    capturedAt: photo.capturedAt,
    localKey: id + '_photo_' + (idx + 1),
  }));

  if (isDemoMode()) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const submission: PosmSubmission = {
      id,
      program: payload.program, kind: payload.kind, brand: payload.brand,
      period: payload.period,
      dealerCode: payload.dealer.code,
      dealerName: payload.dealer.name,
      dealerProvince: payload.dealer.province,
      dealerDistrict: payload.dealer.district,
      dealerAddress: payload.dealer.address,
      tdvName: payload.tdvName.trim(),
      tdvPhone: sanitizePhone(payload.tdvPhone),
      note: payload.note.trim(),
      status: 'Chờ duyệt',
      submittedAt,
      photoCount: payload.photos.length,
      photos: photoRefs,
      isLocalOnly: true,
    };
    await finishDraft(submission, payload);
    return submission;
  }

  // Live Google Apps Script Web App submission
  // Using text/plain avoids CORS preflight issues with Google Apps Script Web Apps
  const json = await request({
    action: 'submit', region: payload.dealer.region, repCode: payload.dealer.repCode,
    retryKey: payload.retryKey,
    id,
    program: payload.program, kind: payload.kind, brand: payload.brand,
    period: payload.period,
    dealerCode: payload.dealer.code,
    dealerName: payload.dealer.name,
    dealerProvince: payload.dealer.province,
    dealerDistrict: payload.dealer.district,
    dealerAddress: payload.dealer.address,
    tdvName: payload.tdvName.trim(),
    tdvPhone: sanitizePhone(payload.tdvPhone),
    note: payload.note.trim(),
    submittedAt,
    photos: payload.photos.map((photo, index) => ({
      fileName: `${payload.dealer.code}_${id}_${index + 1}.jpg`,
      note: photo.note.trim(),
      capturedAt: photo.capturedAt,
      location: photo.gps,
      thumb: photo.thumb,
      dataUrl: photo.dataUrl,
    })),
  }, AbortSignal.timeout?.(90000));

  if (json.id !== id || typeof json.receipt !== 'string' || json.receipt.length < 24 || json.photoCount !== photoRefs.length) {
    throw new Error('Chưa xác nhận đủ ảnh. Hãy tra cứu phiếu trước khi gửi lại.');
  }

  const submission: PosmSubmission = {
    id: json.id || id,
    program: payload.program, kind: payload.kind, brand: payload.brand,
    period: payload.period,
    dealerCode: payload.dealer.code,
    dealerName: payload.dealer.name,
    dealerProvince: payload.dealer.province,
    dealerDistrict: payload.dealer.district,
    dealerAddress: payload.dealer.address,
    tdvName: payload.tdvName.trim(),
    tdvPhone: sanitizePhone(payload.tdvPhone),
    note: payload.note.trim(),
    status: 'Chờ duyệt',
    submittedAt: json.submittedAt || submittedAt,
    photoCount: payload.photos.length,
    photos: photoRefs,
    receipt: json.receipt,
    isLocalOnly: false,
  };

  try { await finishDraft(submission, payload); }
  catch {
    submission.storageWarning = true;
    await deleteDraft(id).catch(() => {});
  }
  return submission;
}
