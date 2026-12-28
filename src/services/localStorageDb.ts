import { PosmSubmission, TdvProfile } from '../types/posm';

const LOCAL_SUBMISSIONS_KEY = import.meta.env.VITE_APPS_SCRIPT_URL?.trim()
  ? 'hmb_posm_live_submissions_v1'
  : 'hmb_posm_local_submissions_v1';
const TDV_PROFILE_KEY = 'hmb_posm_tdv_profile_v1';
const IDB_NAME = 'hmb_posm_media_db';
const IDB_STORE = 'photos';
const IDB_VERSION = 1;

function openMediaDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB không khả dụng trên trình duyệt này.'));
      return;
    }
    const request = indexedDB.open(IDB_NAME, IDB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(IDB_STORE)) {
        db.createObjectStore(IDB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Không thể mở IndexedDB.'));
  });
}

export async function savePhotoDataUrl(key: string, dataUrl: string): Promise<void> {
  try {
    const db = await openMediaDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      tx.objectStore(IDB_STORE).put(dataUrl, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Lỗi lưu ảnh cục bộ.'));
    });
    db.close();
  } catch (err) {
    console.warn('Không thể lưu ảnh vào IndexedDB:', err);
  }
}

export async function loadPhotoDataUrl(key: string): Promise<string | null> {
  try {
    const db = await openMediaDb();
    const result = await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Lỗi đọc ảnh cục bộ.'));
    });
    db.close();
    return result;
  } catch {
    return null;
  }
}

export function getLocalSubmissions(): PosmSubmission[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SUBMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PosmSubmission[]) : [];
  } catch {
    return [];
  }
}

export function saveLocalSubmission(submission: PosmSubmission): PosmSubmission[] {
  const existing = getLocalSubmissions().filter((item) => item.id !== submission.id);
  const next = [submission, ...existing].slice(0, 100);
  try {
    window.localStorage.setItem(LOCAL_SUBMISSIONS_KEY, JSON.stringify(next));
  } catch (err) {
    console.warn('Không thể ghi lịch sử cục bộ:', err);
  }
  return next;
}

export function getSavedTdvProfile(): TdvProfile {
  try {
    const raw = window.localStorage.getItem(TDV_PROFILE_KEY);
    if (!raw) return { name: '', phone: '' };
    const parsed = JSON.parse(raw) as Partial<TdvProfile>;
    return {
      name: typeof parsed.name === 'string' ? parsed.name : '',
      phone: typeof parsed.phone === 'string' ? parsed.phone : '',
    };
  } catch {
    return { name: '', phone: '' };
  }
}

export function saveTdvProfile(profile: TdvProfile): void {
  try {
    window.localStorage.setItem(TDV_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}
