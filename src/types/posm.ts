export type PosmStatus =
  | 'Chờ duyệt'
  | 'Đã duyệt'
  | 'Đã thanh toán'
  | 'Đã đối chiếu bảng hiệu'
  | 'Yêu cầu chụp lại'
  | 'Cần bổ sung';

export type MainTab = 'nghiem-thu' | 'tra-cuu' | 'duyet' | 'dashboard';
export type LookupMode = 'dealer' | 'phone';
export type CaptureStage = 'form' | 'camera' | 'review' | 'success';

export interface Dealer {
  code: string;
  name: string;
  province: string;
  district: string;
  region: string;
  repCode?: string;
  repName?: string;
  address: string;
}

export interface GpsCoords {
  latitude: number;
  longitude: number;
  accuracy: number;
  timestamp: number;
  waitedMs?: number;
}

export interface CapturedPhoto {
  id: string;
  dataUrl: string;
  thumb?: string;
  capturedAt: string; // ISO string
  note: string;
  width: number;
  height: number;
  gps: GpsCoords;
  address: string;
}

export interface SubmissionPhotoRef {
  id: string;
  note?: string;
  capturedAt?: string;
  url?: string; // Remote Google Drive URL or local IndexedDB key reference
  localKey?: string;
}

export interface PosmSubmission {
  id: string;
  period: string;
  dealerCode: string;
  dealerName: string;
  dealerProvince: string;
  dealerDistrict: string;
  dealerAddress: string;
  tdvName: string;
  tdvPhone: string;
  note: string;
  status: PosmStatus;
  reviewNote?: string;
  statusCheckedAt?: number;
  submittedAt: string; // ISO string
  photoCount: number;
  photos: SubmissionPhotoRef[];
  program?: string;
  kind?: string;
  brand?: string;
  receipt?: string;
  publicMonths?: string[];
  thumbs?: string[];
  isLocalOnly?: boolean;
  storageWarning?: boolean;
}

export interface DraftIdentity {
  id: string;
  retryKey: string;
}

export interface SubmitPosmPayload extends DraftIdentity {
  // Preserve the original submission fingerprint when retrying older drafts.
  kind?: string;
  brand?: string;
  program: string;
  period: string;
  dealer: Dealer;
  tdvName: string;
  tdvPhone: string;
  note: string;
  photos: CapturedPhoto[];
}

export interface TdvProfile {
  name: string;
  phone: string;
}
