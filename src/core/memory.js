// A canvas needs four bytes per pixel before image encoding. Keeping this
// bounded prevents a long article from exhausting the tab's memory.
const MAX_RENDER_PIXELS = 48 * 1024 * 1024;
const MAX_CANVAS_EDGE = 32767;

export function getSafeScale({ width, height }, requestedScale, margins) {
  // Account for rounding both margins independently before allocating pixels.
  const extra = (a, b) => margins && (margins[a] || margins[b])
    ? (margins[a] + margins[b]) * 96 / 25.4 + 2 : 0;
  const cssWidth = Math.max(1, Math.ceil(width + extra('left', 'right')));
  const cssHeight = Math.max(1, Math.ceil(height + extra('top', 'bottom')));
  const maxScale = Math.min(
    Math.sqrt(MAX_RENDER_PIXELS / (cssWidth * cssHeight)),
    MAX_CANVAS_EDGE / cssWidth,
    MAX_CANVAS_EDGE / cssHeight
  );
  return Math.min(requestedScale, maxScale);
}

// Keep batches aligned with PDF page boundaries so no page spans two canvases.
// Only use this for page rectangles. Expanded drawers require a single clone.
export function pageBatches(width, ends) {
  const heightLimit = Math.min(MAX_CANVAS_EDGE, Math.floor(MAX_RENDER_PIXELS / width));
  const preferred = Math.min(16384, Math.floor(16 * 1024 * 1024 / width));
  const batches = [];
  let start = 0, first = 0;
  for (let index = 0; index < ends.length; index++) {
    const previous = ends[index - 1] ?? 0;
    if (ends[index] - previous > heightLimit) throw new Error('单页过大，请降低倍率');
    if (index > first && ends[index] - start > preferred) {
      batches.push({ start, end: previous, first, after: index });
      start = previous;
      first = index;
    }
  }
  batches.push({ start, end: ends.at(-1), first, after: ends.length });
  return batches;
}

export function createRenderCanvas({ width, height, scale }, outputFormat, margins, usePng, pixelHeight) {
  const image = outputFormat !== 'pdf';
  const padding = edge => image ? Math.round(margins[edge] * 96 / 25.4 * scale) : 0;
  const left = padding('left');
  const top = padding('top');
  const contentWidth = Math.floor(width * scale);
  const contentHeight = pixelHeight ?? Math.floor(height * scale);
  const paddedWidth = contentWidth + left + padding('right');
  const paddedHeight = contentHeight + top + padding('bottom');
  if (!contentWidth || !contentHeight) throw new Error('导出范围为空，请重新选择');
  if (paddedWidth > MAX_CANVAS_EDGE || paddedHeight > MAX_CANVAS_EDGE || paddedWidth * paddedHeight > MAX_RENDER_PIXELS) {
    throw new Error('图片过大，请降低倍率或减小留白');
  }
  const padded = paddedWidth !== contentWidth || paddedHeight !== contentHeight;
  // Let html2canvas allocate its default canvas when no customization is needed.
  if (!padded && !pixelHeight && (image || !usePng)) return;

  const canvas = document.createElement('canvas');
  canvas.width = paddedWidth;
  canvas.height = paddedHeight;
  // An opaque context lets Chromium emit RGB instead of RGBA PNGs.
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('画布分配失败，请降低倍率或缩小选区');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, paddedWidth, paddedHeight);
  if (padded) {
    // Render directly inside the margins. Clip to prevent adjacent page
    // content from bleeding into the white border.
    ctx.translate(left, top);
    ctx.beginPath();
    ctx.rect(0, 0, contentWidth, contentHeight);
    ctx.clip();
    ctx.beginPath();
  }
  return canvas;
}
