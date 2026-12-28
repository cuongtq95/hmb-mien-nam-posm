// Cap each preview to bound mobile transfer size and Drive preview cache use.
export function makeThumbnail(source: HTMLCanvasElement | HTMLImageElement): string | undefined {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || !source.width || !source.height) return undefined;
  for (const edge of [200, 152, 112, 80, 64, 48, 32, 24, 16]) {
    const scale = Math.min(1, edge / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const jpeg = canvas.toDataURL('image/jpeg', edge < 32 ? 0.15 : edge < 80 ? 0.42 : 0.66).split(',')[1];
    if (jpeg?.startsWith('/9j/') && jpeg.length <= 8000) return jpeg;
  }
  // Optional preview. PhotoStrip keeps a labelled button for the original.
  return undefined;
}
