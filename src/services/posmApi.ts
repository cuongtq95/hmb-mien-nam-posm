import { Dealer, PosmSubmission, SubmitPosmPayload } from '../types/posm';
import { SAMPLE_DEALERS, SAMPLE_SUBMISSIONS } from '../data/sampleData';
import {
  getLocalSubmissions,
  saveLocalSubmission,
  savePhotoDataUrl,
} from './localStorageDb';
import { generateSubmissionId, sanitizePhone } from '../utils/format';

const APPS_SCRIPT_URL = (import.meta.env.VITE_APPS_SCRIPT_URL as string | undefined)?.trim() || '';

let accessCode = '';

async function request(payload: Record<string, unknown>) {
  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    credentials: 'omit',
    body: JSON.stringify({ ...payload, accessCode }),
  });
  if (!response.ok) throw new Error(`Không kết nối được POSM (HTTP ${response.status}).`);
  const result = await response.json();
  if (result.ok !== true) throw new Error(result.error || 'Không xử lý được yêu cầu.');
  return result;
}

export async function unlock(code: string): Promise<Dealer[]> {
  accessCode = code.trim();
  try {
    return await fetchDealers();
  } catch (err) {
    accessCode = '';
    throw err;
  }
}

export async function getPrivatePhoto(id: string, photoId: string): Promise<string> {
  const result = await request({ action: 'photo', id, photoId });
  return result.dataUrl;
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

export async function fetchDealers(): Promise<Dealer[]> {
  if (isDemoMode()) {
    await new Promise((resolve) => setTimeout(resolve, 180));
    return SAMPLE_DEALERS;
  }

  const json = await request({ action: 'dealers' });
  if (json.ok === false || !Array.isArray(json.dealers)) {
    throw new Error(json.error || 'Dữ liệu danh sách đại lý trả về không hợp lệ.');
  }
  return json.dealers;
}

export async function lookupSubmissionsByDealer(dealerCode: string): Promise<PosmSubmission[]> {
  const normalizedCode = dealerCode.trim().toUpperCase();
  const localMatches = getLocalSubmissions().filter(
    (s) => s.dealerCode.trim().toUpperCase() === normalizedCode
  );

  if (isDemoMode()) {
    await new Promise((resolve) => setTimeout(resolve, 150));
    const sampleMatches = SAMPLE_SUBMISSIONS.filter(
      (s) => s.dealerCode.trim().toUpperCase() === normalizedCode
    );
    return mergeSubmissions(sampleMatches, localMatches);
  }

  const json = await request({ action: 'lookupByDealer', dealerCode: normalizedCode });
  if (json.ok === false || !Array.isArray(json.submissions)) {
    throw new Error(json.error || 'Dữ liệu tra cứu đại lý không hợp lệ.');
  }
  return json.submissions;
}

export async function lookupSubmissionsByPhone(phone: string): Promise<PosmSubmission[]> {
  const cleanPhone = sanitizePhone(phone);
  const localMatches = getLocalSubmissions().filter(
    (s) => sanitizePhone(s.tdvPhone) === cleanPhone
  );

  if (isDemoMode()) {
    await new Promise((resolve) => setTimeout(resolve, 180));
    const sampleMatches = SAMPLE_SUBMISSIONS.filter(
      (s) => sanitizePhone(s.tdvPhone) === cleanPhone
    );
    return mergeSubmissions(sampleMatches, localMatches);
  }

  const json = await request({ action: 'lookupByPhone', phone: cleanPhone });
  if (json.ok === false || !Array.isArray(json.submissions)) {
    throw new Error(json.error || 'Dữ liệu tra cứu theo SĐT không hợp lệ.');
  }
  return json.submissions;
}

export async function submitPosmReport(payload: SubmitPosmPayload): Promise<PosmSubmission> {
  const submittedAt = new Date().toISOString();
  const id = generateSubmissionId();

  // Always persist photos in IndexedDB so local history can preview captured images offline
  const photoRefs = await Promise.all(
    payload.photos.map(async (photo, idx) => {
      const localKey = `${id}_photo_${idx + 1}`;
      await savePhotoDataUrl(localKey, photo.dataUrl);
      return {
        id: photo.id,
        note: photo.note.trim() || undefined,
        capturedAt: photo.capturedAt,
        localKey,
      };
    })
  );

  if (isDemoMode()) {
    await new Promise((resolve) => setTimeout(resolve, 350));
    const submission: PosmSubmission = {
      id,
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
    saveLocalSubmission(submission);
    return submission;
  }

  // Live Google Apps Script Web App submission
  // Using text/plain avoids CORS preflight issues with Google Apps Script Web Apps
  const json = await request({
    action: 'submit',
    id,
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
      gps: photo.gps
        ? `${photo.gps.latitude.toFixed(5)}, ${photo.gps.longitude.toFixed(5)}`
        : '',
      dataUrl: photo.dataUrl,
    })),
  });

  if (json.id !== id || !Array.isArray(json.photoIds) || json.photoIds.length !== photoRefs.length) {
    throw new Error('Chưa xác nhận đủ ảnh. Hãy tra cứu phiếu trước khi gửi lại.');
  }

  const submission: PosmSubmission = {
    id: json.id || id,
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
    photos: photoRefs.map((ref, idx) => ({
      ...ref,
      id: json.photoIds[idx],
    })),
    isLocalOnly: false,
  };

  saveLocalSubmission(submission);
  return submission;
}
