import test from 'node:test';
import assert from 'node:assert/strict';
import { pngChunkString } from '../src/core/encoder.js';
import { pageBounds } from '../src/selection/edges.js';
import { getSafeScale, pageBatches } from '../src/core/memory.js';
import { collectBoundaries, planPdfPages } from '../src/core/pagination.js';

const margins = { top: 12, right: 10, bottom: 12, left: 10 };
const a4 = { mode: 'a4', margins, scale: 2, boundaries: { blocks: [], lines: [] } };

test('round outwards after applying the scroll offset and clip to the page', () => {
  const rect = { left: -20.5, right: 65.25, top: -50.75, bottom: 330.5 };
  assert.deepEqual(pageBounds(rect, 10, 100, 300, 400),
    { left: 0, right: 76, top: 49, bottom: 400 });
  assert.equal(pageBounds({ ...rect, left: 65.5 }, 0, 0, 300, 400), null);
  assert.equal(pageBounds(rect, 400, 0, 300, 400), null);
});

test('image scale reserves independent margin pixels and respects safe canvas limits', () => {
  const margin = { top: 50, right: 0, bottom: 15, left: 30 };
  for (const [width, height] of [[600, 300], [4600, 4500], [240, 32000]]) {
    const scale = getSafeScale({ width, height }, 4, margin);
    const extra = edge => Math.round(margin[edge] * 96 / 25.4 * scale);
    const w = Math.floor(width * scale) + extra('left') + extra('right');
    const h = Math.floor(height * scale) + extra('top') + extra('bottom');
    assert.ok(scale <= 4 && w <= 32767 && h <= 32767 && w * h <= 48 * 1024 * 1024);
  }
});

test('only blocks intersecting the selected column influence pagination', () => {
  const root = {
    getBoundingClientRect: () => ({ left: -50, top: -100 }),
    querySelectorAll: () => [[0, 50, 130], [75, 200, 155], [260, 300, 160], [95, 110, 460]]
      .map(([left, right, bottom]) => ({ getBoundingClientRect: () => ({
        left, right, bottom, width: right - left, height: 10
      }) }))
  };
  assert.deepEqual(collectBoundaries(root, { x: 100, y: 200, width: 210, height: 300 }), { blocks: [55], lines: [] });
});

test('preferred boundaries never duplicate or skip a raster row', () => {
  const layout = planPdfPages({ width: 720, height: 36000 }, {
    ...a4, boundaries: { blocks: [0, -1, 500, 500, 1000, 1500, 40000], lines: [] }
  });
  assert.deepEqual(layout.ends.slice(0, 3), [1000, 2000, 3000]);
  let top = 0;
  for (const end of layout.ends) {
    assert.ok(end > top && end - top <= Math.floor(720 * 273 / 190));
    top = end;
  }
  assert.equal(top, 36000);
});

test('long PDF batches cover every page exactly once and cannot exceed the canvas budget', () => {
  const ends = Array.from({ length: 36 }, (_, i) => 1000 * (i + 1));
  const batches = pageBatches(720, ends);
  assert.deepEqual(batches.map(b => [b.start, b.end, b.first, b.after]), [
    [0, 16000, 0, 16], [16000, 32000, 16, 32], [32000, 36000, 32, 36]
  ]);
  assert.throws(() => pageBatches(1200, [33000]), /单页过大/);
});

test('very narrow crops fail early and adaptive PDFs fall back to A4 above the size limit', () => {
  assert.throws(() => planPdfPages({ width: 1, height: 2000 }, a4), /分页过多/);
  const small = planPdfPages({ width: 1400, height: 1000 }, { ...a4, mode: 'adaptive' });
  assert.equal(small.page.orientation, 'l');
  assert.deepEqual(small.ends, [1000]);
  const tall = planPdfPages({ width: 1000, height: 21000 }, { ...a4, scale: 1, mode: 'adaptive' });
  assert.equal(tall.page.format, 'a4');
});

test('PDF stream conversion preserves every byte and limits temporary allocations', () => {
  const bytes = Uint8Array.from({ length: 65538 }, (_, i) => i % 256);
  const chunk = bytes.subarray(1, 65537);
  const expected = Buffer.from(chunk).toString('latin1');
  const fallback = view => Buffer.from(view).toString('latin1');
  assert.equal(pngChunkString(chunk, fallback), expected);
  Object.defineProperty(chunk, 'toBase64', { value: undefined });
  assert.equal(pngChunkString(chunk, fallback), expected);
  assert.equal(pngChunkString(bytes, () => 'large'), 'large');
});

test('A4 prefers a complete block, then the last interline gap, then a hard cut', () => {
  const { ends } = planPdfPages({ width: 190, height: 900 }, {
    ...a4, scale: 1, boundaries: { blocks: [200], lines: [250, 395, 450, 475] }
  });
  assert.deepEqual(ends, [200, 450, 723, 900]);
});

test('enforce the actual page limit after applying preferred breaks', () => {
  const blocks = Array.from({ length: 1100 }, (_, i) => (i + 1) * 200);
  assert.throws(() => planPdfPages({ width: 190, height: 220000 }, {
    ...a4, scale: 1, boundaries: { blocks, lines: [] }
  }), /分页过多/);
});
