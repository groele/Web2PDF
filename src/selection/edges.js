// All hit testing uses viewport CSS pixels. Round outwards once in page
// coordinates so that fractional borders survive export at any scale.
export const SNAP_DISTANCE = 6;

export function pageBounds(rect, x, y, width, height) {
  if (rect.right <= rect.left || rect.bottom <= rect.top) return null;
  const left = Math.max(0, Math.floor(rect.left + x));
  const top = Math.max(0, Math.floor(rect.top + y));
  const right = Math.min(width, Math.ceil(rect.right + x));
  const bottom = Math.min(height, Math.ceil(rect.bottom + y));
  if (right <= left || bottom <= top) return null;
  return { left, top, right, bottom };
}

export const pageWidth = () => Math.max(document.documentElement.scrollWidth, document.body.scrollWidth, innerWidth);
export const pageHeight = () => Math.max(document.documentElement.scrollHeight, document.body.scrollHeight, innerHeight);

export function elementBounds(element) {
  const rect = element.getBoundingClientRect();
  if (!rect.width || !rect.height) return null;
  const box = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  // Intersect with actual clipping ancestors, never the viewport itself:
  // a normal article can continue below the fold.
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (parent === document.documentElement) break;
    const style = getComputedStyle(parent);
    if (style.display === 'inline' || style.display === 'contents' ||
        (style.overflowX === 'visible' && style.overflowY === 'visible')) continue;
    const clip = parent.getBoundingClientRect();
    const sx = clip.width / parent.offsetWidth || 1;
    const sy = clip.height / parent.offsetHeight || 1;
    if (style.overflowX !== 'visible') {
      const left = clip.left + parent.clientLeft * sx;
      box.left = Math.max(left, box.left);
      box.right = Math.min(left + parent.clientWidth * sx, box.right);
    }
    if (style.overflowY !== 'visible') {
      const top = clip.top + parent.clientTop * sy;
      box.top = Math.max(top, box.top);
      box.bottom = Math.min(top + parent.clientHeight * sy, box.bottom);
    }
  }
  return pageBounds(box, scrollX, scrollY, pageWidth(), pageHeight());
}

export function viewportRect(bounds) {
  return { left: bounds.left - scrollX, top: bounds.top - scrollY,
    width: bounds.right - bounds.left, height: bounds.bottom - bounds.top };
}

const overlays = '#wos-region-adjuster,#wos-region-adjuster-panel,#wos-export-target-marker,#wos-mask-overlay,#wos-guidance-banner,#wos-pdf-floating-widget,#wos-toast-message';

// Probe on both sides of the dragged edge. A fixed number of hit tests avoids
// indexing the page or retaining stale boxes when the document scrolls.
export function snapEdge(side, position, cross, corner = false) {
  const horizontal = side === 'left' || side === 'right';
  const offset = horizontal ? scrollX : scrollY;
  const point = position - offset;
  const seen = new Set();
  let best = null;
  let distance = SNAP_DISTANCE;
  const d = SNAP_DISTANCE + 1;
  const probes = [[point, cross], [point - d, cross], [point + d, cross]];
  // If both coordinates miss the target, sample inside the nearby corners.
  if (corner) {
    for (const delta of [-d, d]) probes.push([point - d, cross + delta], [point + d, cross + delta]);
  }
  for (const [probe, perpendicular] of probes) {
    const x = horizontal ? probe : perpendicular;
    const y = horizontal ? perpendicular : probe;
    if (x < 0 || y < 0 || x >= innerWidth || y >= innerHeight) continue;
    for (const el of document.elementsFromPoint(x, y)) {
      if (seen.has(el) || el === document.body || el === document.documentElement || el.closest(overlays)) continue;
      seen.add(el);
      const rect = el.getBoundingClientRect();
      if (rect.width < 8 || rect.height < 8) continue;
      const style = getComputedStyle(el);
      if (style.display === 'inline' || style.visibility !== 'visible' || style.opacity === '0') continue;
      for (const edge of horizontal ? [rect.left, rect.right] : [rect.top, rect.bottom]) {
        const round = side === 'left' || side === 'top' ? Math.floor : Math.ceil;
        const candidate = round(edge + offset);
        const gap = Math.abs(candidate - position);
        if (gap <= SNAP_DISTANCE && (best === null || gap < distance)) {
          best = candidate;
          distance = gap;
        }
      }
    }
  }
  return best;
}
