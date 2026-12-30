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

export function isVisible(element) {
  if (element.checkVisibility) {
    return element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true });
  }
  if (getComputedStyle(element).visibility !== 'visible') return false;
  for (let el = element; el; el = el.parentElement) {
    if (getComputedStyle(el).opacity === '0') return false;
  }
  return true;
}

// Cache only during one hit test. Scroll and layout can change before the next frame.
function clippingBox(parent) {
  const style = getComputedStyle(parent);
  if (style.display === 'inline' || style.display === 'contents' ||
      (style.overflowX === 'visible' && style.overflowY === 'visible')) return null;
  const clip = parent.getBoundingClientRect();
  const sx = parent.offsetWidth ? clip.width / parent.offsetWidth : 1;
  const sy = parent.offsetHeight ? clip.height / parent.offsetHeight : 1;
  const left = clip.left + parent.clientLeft * sx;
  const top = clip.top + parent.clientTop * sy;
  return {
    left: style.overflowX === 'visible' ? -Infinity : left,
    right: style.overflowX === 'visible' ? Infinity : left + parent.clientWidth * sx,
    top: style.overflowY === 'visible' ? -Infinity : top,
    bottom: style.overflowY === 'visible' ? Infinity : top + parent.clientHeight * sy
  };
}

function visibleBox(element, rect, clips) {
  if (!rect.width || !rect.height || !isVisible(element)) return null;
  const box = { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom };
  for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    if (parent === document.documentElement) break;
    if (!clips.has(parent)) clips.set(parent, clippingBox(parent));
    const clip = clips.get(parent);
    if (!clip) continue;
    box.left = Math.max(clip.left, box.left);
    box.right = Math.min(clip.right, box.right);
    box.top = Math.max(clip.top, box.top);
    box.bottom = Math.min(clip.bottom, box.bottom);
    if (box.right <= box.left || box.bottom <= box.top) return null;
  }
  return box;
}

export function elementBounds(element) {
  const box = visibleBox(element, element.getBoundingClientRect(), new Map());
  return box && pageBounds(box, scrollX, scrollY, pageWidth(), pageHeight());
}

export function viewportRect(bounds) {
  return { left: bounds.left - scrollX, top: bounds.top - scrollY,
    width: bounds.right - bounds.left, height: bounds.bottom - bounds.top };
}

const overlays = '#wos-region-adjuster,#wos-region-adjuster-panel,#wos-export-target-marker,#wos-mask-overlay,#wos-guidance-banner,#wos-pdf-floating-widget,#wos-toast-message';

// Both axes share a single 3 × 3 grid at a corner, or three probes on a side.
// Measure each hit once and compare the visible edges, not the unclipped box.
export function snapEdges(sides, x, y) {
  const d = SNAP_DISTANCE + 1;
  const offsets = [0, -d, d];
  const horizontal = sides.some(side => side === 'left' || side === 'right');
  const vertical = sides.some(side => side === 'top' || side === 'bottom');
  const seen = new Set();
  const clips = new Map();
  const result = {};
  const sx = scrollX, sy = scrollY;
  function consider(el) {
    if (seen.has(el) || el === document.body || el === document.documentElement) return;
    seen.add(el);
    if (el.closest(overlays)) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8) return;
    if (getComputedStyle(el).display === 'inline') return;
    const box = visibleBox(el, rect, clips);
    if (!box) return;
    for (const side of sides) {
      const isX = side === 'left' || side === 'right';
      const position = isX ? x : y;
      const round = side === 'left' || side === 'top' ? Math.floor : Math.ceil;
      for (const edge of isX ? [box.left, box.right] : [box.top, box.bottom]) {
        const candidate = round(edge + (isX ? sx : sy));
        const gap = Math.abs(candidate - position);
        if (gap <= SNAP_DISTANCE && (result[side] == null || gap < Math.abs(result[side] - position))) {
          result[side] = candidate;
        }
      }
    }
  }
  for (const dx of horizontal ? offsets : [0]) {
    for (const dy of vertical ? offsets : [0]) {
      const px = x - sx + dx, py = y - sy + dy;
      if (px < 0 || py < 0 || px >= innerWidth || py >= innerHeight) continue;
      for (const el of document.elementsFromPoint(px, py)) consider(el);
      if (sides.every(side => result[side] === (side === 'left' || side === 'right' ? x : y))) return result;
    }
  }
  return result;
}
