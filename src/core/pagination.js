const MAX_CONTINUOUS_HEIGHT_MM = 5000;

const MIN_FILL = 0.62;
const MAX_PAGES = 1000;
const pageLimitMessage = '分页过多，请增加选区宽度或分段导出';

// Merge fragments on the same visual line (links, emphasis, mixed fonts).
// Only use gaps between lines, so a code block can span multiple A4 pages.
function collectLineGaps(element, crop, lines) {
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  const fragments = Array.from(range.getClientRects())
    .filter(rect => rect.width && rect.height && rect.right > crop.left && rect.left < crop.right
      && rect.bottom > crop.top && rect.top < crop.bottom)
    .sort((a, b) => a.top - b.top);
  let previousBottom;
  for (const rect of fragments) {
    if (previousBottom != null && rect.top >= previousBottom) {
      lines.push((previousBottom + rect.top) / 2 - crop.top);
    }
    previousBottom = Math.max(previousBottom ?? rect.bottom, rect.bottom);
  }
}

export function collectBoundaries(root, crop = null, pageHeight = Infinity) {
  const origin = root.getBoundingClientRect();
  const left = origin.left + (crop?.x ?? 0);
  const right = left + (crop?.width ?? origin.width);
  const top = origin.top + (crop?.y ?? 0);
  const bottom = top + (crop?.height ?? origin.height);
  const blocks = [], lines = [];
  for (const el of root.querySelectorAll('h1,h2,h3,h4,p,li,blockquote,pre,figure,table,tr,img,section,article')) {
    const box = el.getBoundingClientRect();
    if (!box.height || !box.width || box.right <= left || box.left >= right ||
        box.bottom <= top || box.top >= bottom) continue;
    const heading = /^H[1-4]$/.test(el.tagName) && el.nextElementSibling;
    const breakAt = heading ? box.top : box.bottom;
    if (breakAt > top && breakAt < bottom) blocks.push(breakAt - top);
    // Short blocks already have a usable boundary before or after them.
    if (box.height > pageHeight * (1 - MIN_FILL) && el.matches('p,pre,li,blockquote') &&
        !el.querySelector('p,pre,li,blockquote,table,figure')) {
      collectLineGaps(el, { left, right, top, bottom }, lines);
    }
  }
  return { blocks, lines };
}

function getPreferredPageBreaks(canvasHeight, defaultPageHeightPx, scale, { blocks, lines }) {
  function makeCursor(boundaries) {
    const candidates = boundaries.map(y => Math.round(y * scale))
      .filter(bottom => bottom > 0 && bottom < canvasHeight).sort((a, b) => a - b);
    let index = 0;
    return (minimum, ideal) => {
      while (index < candidates.length && candidates[index] <= ideal) index++;
      const last = candidates[index - 1];
      return last >= minimum ? last : null;
    };
  }
  const lastBlock = makeCursor(blocks);
  const lastLine = makeCursor(lines);
  const breaks = [];
  let top = 0;
  while (top + defaultPageHeightPx < canvasHeight) {
    if (breaks.length >= MAX_PAGES - 1) throw new Error(pageLimitMessage);
    const ideal = top + defaultPageHeightPx;
    const minimum = top + Math.max(65, Math.floor(defaultPageHeightPx * MIN_FILL));
    top = lastBlock(minimum, ideal) ?? lastLine(minimum, ideal) ?? ideal;
    breaks.push(top);
  }
  return breaks;
}

// Plan against the actual raster size after safe scaling and scroll expansion.
// Page ends are exclusive pixel offsets, including the final row.
export function planPdfPages(canvas, { mode, margins, scale, targetElement, boundaries, capture }) {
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
  if (pageHeightPx < 1 || canvas.height / pageHeightPx > MAX_PAGES) throw new Error(pageLimitMessage);
  const ends = canvas.height <= pageHeightPx ? [] : getPreferredPageBreaks(
    canvas.height, pageHeightPx, scale, boundaries ?? collectBoundaries(targetElement, capture, pageHeightPx / scale)
  );
  ends.push(canvas.height);
  return { page: { orientation: 'p', unit: 'mm', format: 'a4' }, widthMm, ends };
}
