const MAX_CONTINUOUS_HEIGHT_MM = 5000;

export function collectBoundaries(root, crop = null) {
  const origin = root.getBoundingClientRect();
  const left = origin.left + (crop?.x ?? 0);
  const right = left + (crop?.width ?? origin.width);
  const top = origin.top + (crop?.y ?? 0);
  const bottom = top + (crop?.height ?? origin.height);
  const boundaries = [];
  for (const el of root.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,figure,table,tr,img,section,article')) {
    const box = el.getBoundingClientRect();
    if (!box.height || !box.width || box.right <= left || box.left >= right) continue;
    if (box.bottom > top && box.bottom < bottom) boundaries.push(box.bottom - top);
  }
  return boundaries;
}

function getPreferredPageBreaks(canvasHeight, defaultPageHeightPx, scale, boundaries) {
  const candidates = boundaries.map(y => Math.round(y * scale))
    .filter(bottom => bottom > 0 && bottom < canvasHeight).sort((a, b) => a - b);
  const breaks = [];
  let top = 0;
  let candidateIndex = 0;
  while (top + defaultPageHeightPx < canvasHeight) {
    const ideal = top + defaultPageHeightPx;
    const minimum = top + Math.floor(defaultPageHeightPx * 0.62);
    let next = 0;
    while (candidateIndex < candidates.length && candidates[candidateIndex] <= ideal) {
      const bottom = candidates[candidateIndex++];
      if (bottom >= minimum) next = bottom;
    }
    // Avoid a very short page if no useful block boundary was found.
    if (!next || next <= top + 64) next = ideal;
    breaks.push(next);
    top = next;
  }
  return breaks;
}

// Plan against the actual raster size after safe scaling and scroll expansion.
// Page ends are exclusive pixel offsets, including the final row.
export function planPdfPages(canvas, { mode, margins, scale, targetElement, clonedBoundaries, capture }) {
  if (mode === 'adaptive' || mode === 'continuous') {
    const widthMm = canvas.width / scale * 25.4 / 96;
    const pageWidth = widthMm + margins.left + margins.right;
    const pageHeight = canvas.height / scale * 25.4 / 96 + margins.top + margins.bottom;
    if (Math.max(pageWidth, pageHeight) <= MAX_CONTINUOUS_HEIGHT_MM) {
      return {
        page: { orientation: pageWidth > pageHeight ? 'l' : 'p', unit: 'mm', format: [pageWidth, pageHeight] },
        widthMm, ends: [canvas.height]
      };
    }
  }
  const widthMm = 210 - margins.left - margins.right;
  const pageHeightPx = Math.floor((297 - margins.top - margins.bottom) * canvas.width / widthMm);
  if (pageHeightPx < 1 || canvas.height / pageHeightPx > 1000) throw new Error('分页过多，请增加选区宽度或分段导出');
  const ends = canvas.height <= pageHeightPx ? [] : getPreferredPageBreaks(
    canvas.height, pageHeightPx, scale, clonedBoundaries ?? collectBoundaries(targetElement, capture)
  );
  ends.push(canvas.height);
  return { page: { orientation: 'p', unit: 'mm', format: 'a4' }, widthMm, ends };
}
