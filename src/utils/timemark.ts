import { Dealer, GpsCoords } from '../types/posm';
import { formatTimeVN, formatDateVN, sanitizePhone } from './format';

export interface TimemarkMetadata {
  dealer: Dealer;
  tdvName: string;
  tdvPhone: string;
  program: string;
  period: string;
  note?: string;
  photoIndex: number;
  maxPhotos: number;
  capturedAt: Date;
  gps: GpsCoords;
  address: string;
}

export function usableFix(gps: GpsCoords | null, time: number): gps is GpsCoords {
  return !!gps && Math.abs(gps.latitude) <= 90 && Math.abs(gps.longitude) <= 180 &&
    gps.accuracy >= 0 && gps.accuracy <= 150 &&
    (gps.accuracy <= 50 || (gps.waitedMs ?? 0) >= 5000) &&
    time >= gps.timestamp && time - gps.timestamp <= 10000;
}

export function formatGpsLine(gps: GpsCoords): string {
  return `GPS: ${gps.latitude.toFixed(5)}, ${gps.longitude.toFixed(5)} (±${Math.ceil(gps.accuracy)} m)`;
}

function truncateTextToWidth(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = '…';
  let low = 0;
  let high = text.length;
  while (low < high) {
    const mid = Math.ceil((low + high) / 2);
    const candidate = text.slice(0, mid).trimEnd() + ellipsis;
    if (ctx.measureText(candidate).width <= maxWidth) {
      low = mid;
    } else {
      high = mid - 1;
    }
  }
  return text.slice(0, Math.max(0, low)).trimEnd() + ellipsis;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

/**
 * Vẽ thẻ Timemark nhỏ gọn ở góc dưới bên trái ảnh chụp trên canvas.
 * Chứa đầy đủ: Thời gian, Đợt, Thương hiệu & Thứ tự ảnh, Đại lý, Địa chỉ, TDV & SĐT, GPS và Ghi chú.
 */
export function drawTimemarkOnCanvas(
  ctx: CanvasRenderingContext2D,
  canvasWidth: number,
  canvasHeight: number,
  meta: TimemarkMetadata
): void {
  const shortEdge = Math.min(canvasWidth, canvasHeight);
  const scale = Math.max(0.5, Math.min(2.3, shortEdge / 540));

  const margin = Math.max(8, Math.round(16 * scale));
  const padX = Math.max(7, Math.round(11 * scale));
  const padY = Math.max(6, Math.round(8 * scale));
  const accentW = Math.max(3, Math.round(4 * scale));
  const radius = Math.max(6, Math.round(9 * scale));

  const fontFamily = '"Montserrat Variable", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const timeFontSize = Math.max(10, Math.round(15 * scale));
  const badgeFontSize = Math.max(8, Math.round(10 * scale));
  const dealerFontSize = Math.max(9, Math.round(12.5 * scale));
  const infoFontSize = Math.max(8, Math.round(10.5 * scale));

  const isPortrait = canvasHeight > canvasWidth;
  const maxBoxWidth = Math.min(
    canvasWidth - margin * 2,
    Math.round(canvasWidth * (isPortrait ? 0.86 : 0.56))
  );
  const contentMaxWidth = maxBoxWidth - padX * 2 - accentW - Math.round(6 * scale);

  const timeText = `${formatTimeVN(meta.capturedAt)} · ${formatDateVN(meta.capturedAt)}`;
  const badgeText = `HMB POSM · ${meta.photoIndex}/${meta.maxPhotos}`;
  const dealerLineRaw = `${meta.dealer.code} · ${meta.dealer.name}`;
  const addressRaw = meta.address ? 'Google Maps (ước tính): ' + meta.address : 'Vị trí theo tọa độ GPS';
  const warning = meta.gps.accuracy > 50
    ? `CẢNH BÁO ±${Math.ceil(meta.gps.accuracy)} m · Đối chiếu bảng hiệu` : '';
  const tdvLineRaw = `TDV: ${meta.dealer.repCode || ""} ${meta.tdvName.trim()} · ${sanitizePhone(meta.tdvPhone)} · ${meta.period}`;
  const gpsLineRaw = formatGpsLine(meta.gps);
  const noteRaw = meta.note?.trim() ? `Ghi chú: ${meta.note.trim()}` : '';

  // Measure lines to fit box width tightly
  ctx.textBaseline = 'top';

  ctx.font = `700 ${badgeFontSize}px ${fontFamily}`;
  const badgePadX = Math.round(7 * scale);
  const badgePadY = Math.round(3 * scale);
  const badgeW = Math.ceil(ctx.measureText(badgeText).width) + badgePadX * 2;
  const badgeH = Math.round(badgeFontSize + badgePadY * 2);

  ctx.font = `800 ${timeFontSize}px ${fontFamily}`;
  const timeW = Math.ceil(ctx.measureText(timeText).width);
  const row1Gap = Math.round(10 * scale);
  const row1Width = timeW + row1Gap + badgeW;

  ctx.font = `700 ${dealerFontSize}px ${fontFamily}`;
  const programLines: string[] = [];
  let current = '';
  for (const word of meta.program.trim().split(/\s+/)) {
    const candidate = current ? current + ' ' + word : word;
    if (ctx.measureText(candidate).width <= contentMaxWidth) {
      current = candidate;
      continue;
    }
    if (current) programLines.push(current);
    current = '';
    for (const char of word) {
      if (current && ctx.measureText(current + char).width > contentMaxWidth) {
        programLines.push(current);
        current = '';
      }
      current += char;
    }
  }
  if (current) programLines.push(current);
  const programW = Math.max(0, ...programLines.map(line => Math.ceil(ctx.measureText(line).width)));
  const dealerLine = truncateTextToWidth(ctx, dealerLineRaw, contentMaxWidth);
  const dealerW = Math.ceil(ctx.measureText(dealerLine).width);

  ctx.font = `500 ${infoFontSize}px ${fontFamily}`;
  const lines: string[] = [];
  for (const word of addressRaw.split(/\s+/)) {
    const last = lines.length - 1;
    if (last < 0 || ctx.measureText(lines[last] + ' ' + word).width > contentMaxWidth) lines.push(word);
    else lines[last] += ' ' + word;
  }
  if (warning) lines.push(warning);
  const addressW = Math.max(...lines.map(line => Math.ceil(ctx.measureText(line).width)));

  const tdvLine = truncateTextToWidth(ctx, tdvLineRaw, contentMaxWidth);
  const tdvW = Math.ceil(ctx.measureText(tdvLine).width);

  const gpsLine = gpsLineRaw;
  const gpsW = Math.ceil(ctx.measureText(gpsLine).width);

  const noteLine = noteRaw ? truncateTextToWidth(ctx, noteRaw, contentMaxWidth) : '';
  const noteW = noteLine ? Math.ceil(ctx.measureText(noteLine).width) : 0;

  const naturalContentW = Math.max(row1Width, programW, dealerW, addressW, tdvW, gpsW, noteW);
  const finalContentW = Math.min(contentMaxWidth, naturalContentW);
  const boxW = finalContentW + padX * 2 + accentW + Math.round(6 * scale);

  const row1H = Math.max(Math.round(timeFontSize * 1.2), badgeH);
  const dealerH = Math.round(dealerFontSize * 1.32);
  const infoH = Math.round(infoFontSize * 1.38);
  const gapSmall = Math.round(3 * scale);
  const gapHeader = Math.round(5 * scale);

  const totalTextH =
    row1H +
    gapHeader +
    (dealerH + gapSmall) * (1 + programLines.length) +
    infoH * (2 + lines.length) +
    gapSmall * (1 + lines.length) +
    (noteLine ? gapSmall + infoH : 0);

  const boxH = totalTextH + padY * 2;
  const boxX = margin;
  const boxY = canvasHeight - margin - boxH;

  ctx.save();

  // Frosted dark card background
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.fillStyle = 'rgba(14, 12, 12, 0.76)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = Math.max(1, Math.round(1 * scale));
  ctx.stroke();

  // Left brand red accent bar (clipped cleanly inside card)
  ctx.save();
  drawRoundedRect(ctx, boxX, boxY, boxW, boxH, radius);
  ctx.clip();
  ctx.fillStyle = '#C8161D';
  ctx.fillRect(boxX, boxY, accentW, boxH);
  ctx.restore();

  const textX = boxX + accentW + Math.round(6 * scale) + Math.round(padX * 0.6);
  let cursorY = boxY + padY;

  // Row 1: Timestamp + Compact HMB POSM Badge
  ctx.font = `800 ${timeFontSize}px ${fontFamily}`;
  ctx.fillStyle = '#FFFFFF';
  const timeTextSafe = truncateTextToWidth(
    ctx,
    timeText,
    Math.max(80, finalContentW - badgeW - row1Gap)
  );
  ctx.fillText(timeTextSafe, textX, cursorY + Math.round((row1H - timeFontSize) / 2));

  const badgeX = boxX + boxW - padX - badgeW;
  const badgeY = cursorY + Math.round((row1H - badgeH) / 2);
  drawRoundedRect(ctx, badgeX, badgeY, badgeW, badgeH, Math.round(5 * scale));
  ctx.fillStyle = '#C8161D';
  ctx.fill();

  ctx.font = `700 ${badgeFontSize}px ${fontFamily}`;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(badgeText, badgeX + badgePadX, badgeY + badgePadY);

  cursorY += row1H + gapHeader;

  // Row 2: Dealer Code + Name
  ctx.font = `700 ${dealerFontSize}px ${fontFamily}`;
  ctx.fillStyle = '#FFFFFF';
  for (const line of programLines) {
    ctx.fillText(line, textX, cursorY);
    cursorY += dealerH + gapSmall;
  }
  ctx.fillText(dealerLine, textX, cursorY);
  cursorY += dealerH + gapSmall;

  // Row 3: Capture address
  ctx.font = `500 ${infoFontSize}px ${fontFamily}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  for (const line of lines) {
    if (warning && line === warning) {
      ctx.fillStyle = '#FFB020';
      ctx.fillRect(textX - 1, cursorY - 1, finalContentW + 2, infoH + 1);
      ctx.fillStyle = '#281700';
      ctx.font = `800 ${infoFontSize}px ${fontFamily}`;
    }
    ctx.fillText(line, textX, cursorY, finalContentW);
    cursorY += infoH + gapSmall;
  }

  ctx.font = `500 ${infoFontSize}px ${fontFamily}`;
  // Row 4: TDV Name · Phone · Period
  ctx.fillStyle = 'rgba(255, 255, 255, 0.88)';
  ctx.fillText(tdvLine, textX, cursorY);
  cursorY += infoH + gapSmall;

  // Row 5: GPS Coordinates
  ctx.fillStyle = meta.gps ? '#FDE68A' : 'rgba(255, 255, 255, 0.72)';
  ctx.fillText(gpsLine, textX, cursorY, finalContentW);

  // Optional Row 6: General Note
  if (noteLine) {
    cursorY += infoH + gapSmall;
    ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
    ctx.fillText(noteLine, textX, cursorY);
  }

  ctx.restore();
}
