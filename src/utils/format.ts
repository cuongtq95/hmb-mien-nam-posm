import { PosmStatus } from '../types/posm';

export const STATUS_STYLES: Record<
  PosmStatus,
  { bg: string; text: string; border: string; activeBg: string; activeBorder: string }
> = {
  'Chờ duyệt': {
    bg: 'bg-[#FEF3C7]',
    text: 'text-[#92400E]',
    border: 'border-[#FDE68A]',
    activeBg: 'bg-[#FDE68A]',
    activeBorder: 'border-[#D97706]',
  },
  'Đã thanh toán': {
    bg: 'bg-[#E0F2FE]',
    text: 'text-[#075985]',
    border: 'border-[#BAE6FD]',
    activeBg: 'bg-[#BAE6FD]',
    activeBorder: 'border-[#0284C7]',
  },
  'Đã đối chiếu bảng hiệu': {
    bg: 'bg-[#F1F5F9]',
    text: 'text-[#334155]',
    border: 'border-[#E2E8F0]',
    activeBg: 'bg-[#E2E8F0]',
    activeBorder: 'border-[#64748B]',
  },
  'Yêu cầu chụp lại': {
    bg: 'bg-[#F3E8FF]',
    text: 'text-[#6B21A8]',
    border: 'border-[#E9D5FF]',
    activeBg: 'bg-[#E9D5FF]',
    activeBorder: 'border-[#9333EA]',
  },
  'Đã duyệt': {
    bg: 'bg-[#DCFCE7]',
    text: 'text-[#166534]',
    border: 'border-[#BBF7D0]',
    activeBg: 'bg-[#BBF7D0]',
    activeBorder: 'border-[#16A34A]',
  },
  'Cần bổ sung': {
    bg: 'bg-[#FFEDD5]',
    text: 'text-[#9A3412]',
    border: 'border-[#FED7AA]',
    activeBg: 'bg-[#FED7AA]',
    activeBorder: 'border-[#EA580C]',
  },
};

export const STATUS_DISPLAY_ORDER: PosmStatus[] = [
  'Chờ duyệt',
  'Đã thanh toán',
  'Đã đối chiếu bảng hiệu',
  'Yêu cầu chụp lại',
  'Đã duyệt',
  'Cần bổ sung',
];

export function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .trim();
}

export function sanitizePhone(value: string): string {
  return value.replace(/\D/g, '');
}

export function normalizeLookupPhone(value: string): string {
  const digits = value.replace(/[\s().-]/g, '').replace(/^\+?84(?=[35789]\d{8}$)/, '0');
  return /^0[35789]\d{8}$/.test(digits) ? digits : '';
}

export function isValidVietnamPhone(value: string): boolean {
  const digits = sanitizePhone(value);
  return /^0[35789]\d{8}$/.test(digits);
}

const vnZone = { timeZone: 'Asia/Ho_Chi_Minh' };
const vnDate = new Intl.DateTimeFormat('en-GB', { ...vnZone, day: '2-digit', month: '2-digit', year: 'numeric' });
const vnTime = new Intl.DateTimeFormat('en-GB', { ...vnZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
export const formatDateVN = (date: Date) => vnDate.format(date);
export const formatTimeVN = (date: Date) => vnTime.format(date);
export const capturePeriod = (date: Date) => 'Tháng ' + formatDateVN(date).slice(3);

export function formatDateTimeVN(isoString: string): string {
  const date = new Date(isoString);
  return Number.isNaN(date.getTime()) ? isoString : `${formatDateVN(date)} ${formatTimeVN(date)}`;
}

export function generateSubmissionId(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(
    now.getHours()
  )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const rand = crypto.getRandomValues(new Uint32Array(1))[0].toString(36).padStart(4, '0').slice(-4).toUpperCase();
  return `HMB-${stamp}-${rand}`;
}
