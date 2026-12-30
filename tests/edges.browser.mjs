import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

export async function runEdgeChecks(page) {
  const box = () => page.locator('#wos-region-adjuster').boundingBox();
  const launch = async (html, action = 'start_picker', options = {}) => {
    await page.goto('http://127.0.0.1:8765/tests/scroll-sidebar.html');
    await page.setContent('<!doctype html><style>body{margin:0;min-height:2000px}</style>' + html);
    await page.evaluate(() => {
      window.chrome = { runtime: { onMessage: { addListener(fn) { window.message = fn; } } } };
    });
    await page.addStyleTag({ path: 'content.css' });
    for (const path of ['libs/html2canvas.min.js', 'libs/jspdf.umd.min.js','content.js']) await page.addScriptTag({ path });
    await page.evaluate(({ action, options }) => window.message({
      action, options: { outputFormat: 'png', resolutionScale: 2, ...options }
    }, null, () => {}), { action, options });
  };
  const hover = async (x, y) => {
    await page.mouse.move(x, y);
    const marker = page.locator('#wos-export-target-marker');
    await marker.waitFor({ state: 'visible' });
    return marker.boundingBox();
  };
  await launch(`<style>article{position:absolute;top:150.25px;left:-10.5px;width:210.75px;height:120.25px;background:green}</style>
    <article></article><div style="opacity:0;position:absolute;top:175px;left:80px">
    <div style="width:80px;height:75px"></div></div>`);
  const expected = { x: 0, y: 150, width: 201, height: 121 };
  assert.deepEqual(await hover(120, 210), expected);
  await page.mouse.click(120, 210);
  assert.deepEqual(await box(), expected);
  const download = page.waitForEvent('download');
  await page.locator('[data-action="export"]').click();
  const stream = await (await download).createReadStream();
  const chunks = [];
  for await (const chunk of stream) chunks.push(chunk);
  const png = Buffer.concat(chunks);
  assert.equal(png.readUInt32BE(16), 402);
  assert.equal(png.readUInt32BE(20), 242);

  await launch(`<div style="margin:120px;width:250px;height:90px;overflow:hidden;border:3px solid">
    <article style="margin-left:-20px;width:320px;height:150px"></article></div>`);
  assert.deepEqual(await hover(200, 140), { x: 123, y: 123, width: 250, height: 90 });
  await page.mouse.click(200, 140);
  assert.deepEqual(await box(), { x: 123, y: 123, width: 250, height: 90 });

  await launch(`<aside style="height:100px"><h2 style="margin:0">DOI: sidebar</h2></aside><article hidden><h1>Abstract</h1></article>
    <section style="position:absolute;top:0;opacity:0"><article><h1>DOI: invisible article</h1></article></section>
    <main style="display:flex"><article style="flex:none;width:420px;height:320px"><header><h1>DOI: article</h1></header>
    <p>Article body</p></article><aside>${'navigation '.repeat(500)}</aside></main>`, 'preview_smart');
  assert.deepEqual(await box(), await page.locator('main article').boundingBox());

  await launch(`<style>article{margin:140px;width:240px;height:160px}figure{position:absolute;left:480px;top:140px;margin:0;width:120px;height:160px}</style>
    <article></article><figure></figure>`);
  await page.mouse.click(200, 200);
  async function drag(delta, alt = false) {
    const h = await page.locator('[data-edge="right"]').boundingBox();
    const x = h.x + h.width / 2;
    const y = h.y + h.height / 2;
    await page.mouse.move(x, y);
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.down();
    await page.mouse.move(x + delta, y);
    await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
  }
  await drag(96);
  assert.equal((await box()).width, 340, 'snap to nearby figure');
  await drag(-3, true);
  assert.equal((await box()).width, 337, 'Alt bypass');
  await page.locator('[data-edge="right"]').focus();
  await page.keyboard.press('ArrowRight');
  assert.equal((await box()).width, 338, 'keyboard precision');
  await drag(-10);
  assert.equal((await box()).width, 328, 'outside snap radius');
  await page.locator('[data-action="reset-size"]').click();
  assert.equal((await box()).width, 240);
  const corner = await page.locator('[data-edge="bottom-right"]').boundingBox();
  const cx = corner.x + corner.width / 2;
  const cy = corner.y + corner.height / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.evaluate(() => {
    window.probes = 0;
    const probe = document.elementsFromPoint.bind(document);
    document.elementsFromPoint = (...args) => { window.probes++; return probe(...args); };
  });
  await page.mouse.move(cx + 224, cy + 4);
  await page.waitForFunction(() => document.querySelector('#wos-region-adjuster').dataset.snapped === 'bottom right');
  const probes = await page.evaluate(() => window.probes);
  assert.ok(probes > 0 && probes <= 9, 'the axes share a single probe grid');
  await page.mouse.up();
  assert.deepEqual(await box(), { x: 140, y: 140, width: 460, height: 160 }, 'snap from outside both edges');

  await launch(`<style>article{margin:140px;width:240px;height:160px}
    figure{position:absolute;left:480px;top:140px;margin:0;width:120px;height:160px;border:10px solid;overflow:hidden}
    section{margin-left:-4px;width:120px;height:140px}</style>
    <article></article><figure><section></section></figure>
    <div style="opacity:0;position:absolute;top:140px;left:486px"><div style="width:100px;height:160px"></div></div>`);
  await page.mouse.click(200, 200);
  await drag(106);
  assert.equal((await box()).width, 350, 'ignore transparent ancestors and snap to the visible clipped edge');

  await launch(`<div style="margin-top:120px;width:180px;height:140px"></div>
    <div style="margin-top:120px;width:310px;height:140px"></div>`);
  await hover(80, 160);
  await page.evaluate(() => window.scrollTo(0, 260));
  await page.waitForFunction(() => document.querySelector('#wos-export-target-marker').offsetWidth === 310);
  await page.mouse.click(80, 160);
  assert.deepEqual(await box(), { x: 0, y: 120, width: 310, height: 140 });
  console.log('Selection geometry, PNG dimensions, clipping, smart detection, snapping and scroll passed');

  async function pdfHeights() {
    const download = page.waitForEvent('download');
    await page.locator('[data-action="export"]').click();
    const parts = [];
    for await (const chunk of await (await download).createReadStream()) parts.push(chunk);
    const pdf = Buffer.concat(parts).toString('latin1');
    return Array.from(pdf.matchAll(/\/Height (\d+)/g), match => Number(match[1]));
  }
  // A hard cut at raster row 1054 crosses the 17th line. End after 16 full lines.
  const pdfOptions = { outputFormat: 'pdf', exportMode: 'a4' };
  for (const tag of ['pre', 'p']) {
    const lines = Array.from({ length: 40 }, (_, i) => `Text <b>line</b> ${i}`).join('\n');
    const scroll = tag === 'p' ? 'overflow:auto;height:200px' : '';
    await launch(`<style>article{width:367px;${scroll}}${tag}{white-space:pre;margin:0;font:20px/32px monospace}</style>
      <article><${tag}>${lines}</${tag}></article>`, 'preview_smart', pdfOptions);
    assert.equal(await page.locator('.wos-region-scroll-mode').count(), scroll ? 1 : 0);
    const heights = await pdfHeights();
    assert.equal(heights.length, 3);
    assert.ok(Math.abs(heights[0] - 1024) <= 4 && Math.abs(heights[0] + heights[1] - 2048) <= 4,
      `break between lines in ${tag}: ${heights}`);
    assert.equal(heights.reduce((a, b) => a + b), 2560);
  }
  await launch(`<article style="width:367px"><div style="height:420px"></div>
    <h2 style="height:50px;margin:0">Heading</h2><p style="height:170px;margin:0">Next paragraph</p></article>`,
    'preview_smart', pdfOptions);
  assert.deepEqual(await pdfHeights(), [840, 440], 'keep the heading with the following block');
  console.log('A4 text, expanded scroll content and heading breaks passed');

  // 36,000 output rows exceed Chromium's single-canvas edge limit. Every
  // 500px band is an A4 page, with a unique color identifying its order.
  const bands = Array.from({ length: 36 }, (_, index) =>
    `<p style="background:rgb(${index * 6},40,100)">Row ${index}</p>`).join('');
  await launch(`<style>article{width:360px}p{margin:0;height:500px}</style>
    <article>${bands}</article>`, 'preview_smart', { outputFormat: 'pdf', exportMode: 'a4' });
  await page.evaluate(() => {
    window.batches = [];
    const render = window.html2canvas;
    window.html2canvas = async (el, options) => {
      const canvas = await render(el, options);
      window.batches.push({ top: options.y, height: canvas.height, width: canvas.width });
      return canvas;
    };
  });
  const pdfDownload = page.waitForEvent('download');
  await page.locator('[data-action="export"]').click();
  const pdf = await pdfDownload;
  const parts = [];
  for await (const chunk of await pdf.createReadStream()) parts.push(chunk);
  const binary = Buffer.concat(parts).toString('latin1');
  assert.equal(binary.match(/\/Type \/Page\b/g)?.length, 36);
  assert.equal(binary.match(/\/Subtype \/Image/g)?.length, 36);
  const batches = await page.evaluate(() => window.batches);
  assert.ok(batches.length > 1);
  let rows = 0;
  for (const batch of batches) {
    assert.equal(batch.width, 720);
    assert.equal(batch.top * 2, rows);
    assert.ok(batch.height <= 16384);
    rows += batch.height;
  }
  assert.equal(rows, 36000);
  await mkdir('test-output', { recursive: true });
  await pdf.saveAs('test-output/long-article.pdf');
  console.log('Long A4 export passed', batches);
}
