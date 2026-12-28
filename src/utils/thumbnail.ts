// Cap each preview so three photos plus the existing metadata fit in one Sheet cell.
export function makeThumbnail(source: HTMLCanvasElement | HTMLImageElement): string {
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx || !source.width || !source.height) return '';
  for (const edge of [200, 152, 112, 80]) {
    const scale = Math.min(1, edge / Math.max(source.width, source.height));
    canvas.width = Math.max(1, Math.round(source.width * scale));
    canvas.height = Math.max(1, Math.round(source.height * scale));
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    const jpeg = canvas.toDataURL('image/jpeg', 0.66).split(',')[1];
    if (jpeg?.startsWith('/9j/') && jpeg.length <= 8000) return jpeg;
  }
  return '';
}
