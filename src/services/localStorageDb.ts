import { PosmSubmission, TdvProfile, SubmitPosmPayload } from '../types/posm';

const LOCAL_SUBMISSIONS_KEY = import.meta.env.VITE_APPS_SCRIPT_URL?.trim()
  ? 'hmb_posm_live_submissions_v1'
  : 'hmb_posm_local_submissions_v1';
let historyFallback: PosmSubmission[] | undefined;
const historyKey = 'history:' + LOCAL_SUBMISSIONS_KEY;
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

const draftPrefix = 'draft:' + LOCAL_SUBMISSIONS_KEY + ':';
let writes: Promise<void> = Promise.resolve();

// Serialize writes so a slow GPS enrichment or note edit cannot resurrect a deleted draft.
function mutate(change: (store: IDBObjectStore) => void) {
  const task = writes.then(async () => {
    const db = await openMediaDb();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(IDB_STORE, 'readwrite');
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error ?? new Error('Không lưu được dữ liệu trên máy.'));
        try { change(tx.objectStore(IDB_STORE)); }
        catch (error) { tx.abort(); reject(error); }
      });
    } finally { db.close(); }
  });
  writes = task.catch(() => {});
  return task;
}

export function saveDraft(draft: SubmitPosmPayload) {
  return mutate(store => {
    const key = draftPrefix + draft.id;
    if (draft.photos.length) store.put({ ...draft, savedAt: Date.now() }, key);
    else store.delete(key);
  });
}

export function deleteDraft(id: string) {
  return mutate(store => { store.delete(draftPrefix + id); });
}

export async function latestDraft(): Promise<SubmitPosmPayload | undefined> {
  await writes;
  const db = await openMediaDb();
  try {
    const backup = await new Promise<PosmSubmission[] | undefined>((resolve, reject) => {
      const req = db.transaction(IDB_STORE).objectStore(IDB_STORE).get(historyKey);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    if (Array.isArray(backup)) historyFallback = mergeLocalHistory(getLocalSubmissions(), backup);
    const rows = await new Promise<Array<SubmitPosmPayload & { savedAt: number }>>((resolve, reject) => {
      const req = db.transaction(IDB_STORE).objectStore(IDB_STORE)
        .getAll(IDBKeyRange.bound(draftPrefix, draftPrefix + '\uffff'));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return rows.sort((a,b) => b.savedAt - a.savedAt)[0];
  } finally { db.close(); }
}

// Both environments share the old media store. Never touch draft keys or another app's data.
export function pruneMedia() {
  return mutate(store => {
    const retained = new Set<string>();
    for (const name of ['hmb_posm_live_submissions_v1', 'hmb_posm_local_submissions_v1']) {
      const history: PosmSubmission[] = JSON.parse(localStorage.getItem(name) || '[]');
      if (!Array.isArray(history)) return;
      for (const item of history.slice(0, 100)) {
        for (const photo of item.photos) if (photo.localKey) retained.add(photo.localKey);
      }
    }
    for (const name of ['hmb_posm_live_submissions_v1', 'hmb_posm_local_submissions_v1']) {
      const backup = store.get('history:' + name);
      backup.onsuccess = () => {
        for (const item of backup.result || []) {
          for (const photo of item.photos) if (photo.localKey) retained.add(photo.localKey);
        }
      };
    }
    const keys = store.openKeyCursor();
    keys.onsuccess = () => {
      const cursor = keys.result;
      if (!cursor) return;
      const key = cursor.key;
      if (typeof key === 'string' && /^HMB-\d{8}-\d{6}-[A-Z0-9]{4}_photo_\d+$/.test(key) && !retained.has(key)) {
        store.delete(key);
      }
      cursor.continue();
    };
  });
}

export async function finishDraft(submission: PosmSubmission, payload: SubmitPosmPayload) {
  // Older drafts may have no valid submission time. Stamp once when first committed.
  const saved = Number.isFinite(Date.parse(submission.submittedAt)) ? submission :
    { ...submission, submittedAt: new Date().toISOString() };
  await commitHistory([saved], store => {
    for (const [index, photo] of payload.photos.entries()) {
      store.put(photo.dataUrl, submission.photos[index].localKey!);
    }
    store.delete(draftPrefix + submission.id);
  });
  await pruneMedia().catch(() => {});
}

export async function loadPhotoDataUrl(key: string): Promise<string | null> {
  const db = await openMediaDb().catch(() => null);
  if (!db) return null;
  try {
    return await new Promise<string | null>((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(key);
      req.onsuccess = () => resolve(typeof req.result === 'string' ? req.result : null);
      req.onerror = () => reject(req.error ?? new Error('Lỗi đọc ảnh cục bộ.'));
    });
  } catch {
    return null;
  } finally { db.close(); }
}

function readLocalHistory(): PosmSubmission[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_SUBMISSIONS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as PosmSubmission[]) : [];
  } catch {
    return [];
  }
}

// Merge by receipt, not by array position. Review updates may arrive out of order across tabs.
function mergeLocalHistory(...sources: PosmSubmission[][]): PosmSubmission[] {
  const byId = new Map<string, PosmSubmission>();
  const time = (row: PosmSubmission) => Date.parse(row.submittedAt) || 0;
  for (const rows of sources) {
    for (const row of rows) {
      if (!row?.id) continue;
      const old = byId.get(row.id);
      const newerReview = (row.statusCheckedAt || 0) - (old?.statusCheckedAt || 0);
      if (!old || newerReview > 0 || (newerReview === 0 && time(row) > time(old))) {
        byId.set(row.id, row);
      }
    }
  }
  return Array.from(byId.values()).sort((a,b) => time(b) - time(a)).slice(0,100);
}

export function getLocalSubmissions(): PosmSubmission[] {
  return mergeLocalHistory(readLocalHistory(), historyFallback || []);
}

function mirrorHistory(rows: PosmSubmission[]) {
  const next = mergeLocalHistory(rows, getLocalSubmissions());
  try {
    window.localStorage.setItem(LOCAL_SUBMISSIONS_KEY, JSON.stringify(next));
    historyFallback = undefined;
  } catch {
    historyFallback = next;
  }
  return next;
}

export function saveLocalSubmission(submission: PosmSubmission) {
  return mirrorHistory([submission]);
}

// Read and update the index in the same transaction as the photos, including across tabs.
async function commitHistory(changes: PosmSubmission[], writeMedia?: (store: IDBObjectStore) => void) {
  let committed: PosmSubmission[] = [];
  await mutate(store => {
    const read = store.get(historyKey);
    read.onsuccess = () => {
      committed = mergeLocalHistory(changes, getLocalSubmissions(), Array.isArray(read.result) ? read.result : []);
      store.put(committed, historyKey);
    };
    writeMedia?.(store);
  });
  return mirrorHistory(committed);
}

export async function persistReviewUpdates(rows: PosmSubmission[]) {
  try {
    return await commitHistory(rows);
  } catch {
    // Private browsing can leave only localStorage available.
    return mirrorHistory(rows);
  }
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
