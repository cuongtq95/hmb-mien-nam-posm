import { Dealer, PosmSubmission, SubmitPosmPayload } from '../types/posm';
import { SAMPLE_DEALERS, SAMPLE_SUBMISSIONS } from '../data/sampleData';
import {
  getLocalSubmissions,
  saveLocalSubmission,
  savePhotoDataUrl,
} from './localStorageDb';
import { generateSubmissionId, sanitizePhone } from '../utils/format';

const APPS_SCRIPT_URL = (import.meta.env.VITE_APPS_SCRIPT_URL as string | undefined)?.trim() || '';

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

  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set('action', 'dealers');
  const response = await fetch(url.toString(), { method: 'GET' });
  if (!response.ok) {
    throw new Error(`Không tải được danh sách đại lý (HTTP ${response.status}).`);
  }
  const json = (await response.json()) as { ok?: boolean; dealers?: Dealer[]; error?: string };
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

  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set('action', 'lookupByDealer');
  url.searchParams.set('dealerCode', normalizedCode);
  const response = await fetch(url.toString(), { method: 'GET' });
  if (!response.ok) {
    throw new Error(`Không tra cứu được dữ liệu đại lý (HTTP ${response.status}).`);
  }
  const json = (await response.json()) as {
    ok?: boolean;
    submissions?: PosmSubmission[];
    error?: string;
  };
  if (json.ok === false || !Array.isArray(json.submissions)) {
    throw new Error(json.error || 'Dữ liệu tra cứu đại lý không hợp lệ.');
  }
  return mergeSubmissions(json.submissions, localMatches);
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

  const url = new URL(APPS_SCRIPT_URL);
  url.searchParams.set('action', 'lookupByPhone');
  url.searchParams.set('phone', cleanPhone);
  const response = await fetch(url.toString(), { method: 'GET' });
  if (!response.ok) {
    throw new Error(`Không tra cứu được dữ liệu theo SĐT (HTTP ${response.status}).`);
  }
  const json = (await response.json()) as {
    ok?: boolean;
    submissions?: PosmSubmission[];
    error?: string;
  };
  if (json.ok === false || !Array.isArray(json.submissions)) {
    throw new Error(json.error || 'Dữ liệu tra cứu theo SĐT không hợp lệ.');
  }
  return mergeSubmissions(json.submissions, localMatches);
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
  const body = JSON.stringify({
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

  const response = await fetch(APPS_SCRIPT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body,
  });

  if (!response.ok) {
    throw new Error(`Gửi phiếu thất bại (HTTP ${response.status}).`);
  }

  const json = (await response.json()) as {
    ok?: boolean;
    id?: string;
    photoUrls?: string[];
    error?: string;
  };
  if (json.ok === false) {
    throw new Error(json.error || 'Google Apps Script từ chối lưu phiếu.');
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
      url: json.photoUrls?.[idx],
    })),
    isLocalOnly: false,
  };

  saveLocalSubmission(submission);
  return submission;
}
