import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const baseDir = fileURLToPath(new URL('../', import.meta.url));
const runId = new Date().toISOString().replace(/[:.]/g, '-');
const outputDir = path.join(baseDir, 'test-output', 'extension-e2e-' + runId);
await mkdir(outputDir, { recursive: true });

// Keep the origin covered by the manifest, but serve only local HTML. Neither
// the page nor the test harness injects extension code, CSS or a mock runtime.
const fixtureUrl = 'https://test.webofscience.com/tests/test-guidance.html';
const fixture = (await readFile(path.join(baseDir, 'tests/test-guidance.html'), 'utf8'))
  .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
  .replace('<link rel="stylesheet" href="../content.css">', '');
assert.doesNotMatch(fixture, /<script\b|content\.css|wos-pdf-floating-widget/i);

const context = await chromium.launchPersistentContext('', {
  channel: 'chromium',
  executablePath: process.env.WEB2PDF_BROWSER_PATH,
  args: ['--disable-extensions-except=' + baseDir, '--load-extension=' + baseDir],
  viewport: { width: 1280, height: 900 },
  acceptDownloads: true,
  timeout: 30000
});
try {
  context.setDefaultTimeout(15000);
  await context.route('**/*', route => route.request().url() === fixtureUrl
    ? route.fulfill({ contentType: 'text/html; charset=utf-8', body: fixture })
    : route.abort());
  const page = await context.newPage();
  await page.goto(fixtureUrl);
  const widget = page.locator('#wos-pdf-floating-widget');
  await widget.waitFor();
  const smartButton = widget.locator('#wos-btn-auto-export');
  assert.match(await smartButton.innerText(), /智能导出 PDF/);
  assert.equal(await widget.evaluate(el => getComputedStyle(el).position), 'fixed');
  await smartButton.click();
  const panel = page.locator('#wos-region-adjuster-panel');
  await panel.waitFor();
  await page.locator('#wos-mask-overlay').waitFor({ state: 'attached' });
  const handles = await page.locator('#wos-region-adjuster .wos-region-handle').count();
  assert.equal(handles, 8);
  assert.match(await panel.innerText(), /导出文件/);
  await page.screenshot({ path: path.join(outputDir, 'smart-selection.png') });

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    panel.locator('[data-action="export"]').click()
  ]);
  const name = path.basename(download.suggestedFilename());
  assert.match(name, /\.pdf$/i);
  const pdfPath = path.join(outputDir, name);
  await download.saveAs(pdfPath);
  const bytes = await readFile(pdfPath);
  assert.ok(bytes.length > 512 && bytes.subarray(0, 5).equals(Buffer.from('%PDF-')));
  assert.ok(bytes.includes('/Subtype /Image') && bytes.includes('%%EOF'));
  await panel.waitFor({ state: 'detached' });

  await widget.locator('#wos-btn-pick-export').click();
  await page.locator('#wos-export-target-marker').waitFor({ state: 'attached' });
  await page.locator('article.main-record').click();
  await panel.locator('[data-action="cancel"]').click();
  await panel.waitFor({ state: 'detached' });

  const result = { fixtureUrl, handles, download: { name, bytes: bytes.length } };
  await writeFile(path.join(outputDir, 'result.json'), JSON.stringify(result, null, 2));
  console.log('Unpacked extension passed', result);
} finally {
  await context.close();
}
