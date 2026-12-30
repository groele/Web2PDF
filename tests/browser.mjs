import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { runEdgeChecks } from './edges.browser.mjs';

// Serve only the fixtures and shipped files, without binding a local port.
const files = new Set(['tests/scroll-sidebar.html', 'popup.html', 'popup.css', 'popup.js',
  'content.js', 'content.css', 'libs/html2canvas.min.js', 'libs/jspdf.umd.min.js']);
const browser = await chromium.launch({ executablePath: process.env.WEB2PDF_BROWSER_PATH });
try {
  const context = await browser.newContext({ acceptDownloads: true });
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    const path = url.pathname.slice(1);
    if (url.origin === 'http://127.0.0.1:8765' && files.has(path)) return route.fulfill({ path });
    return route.abort();
  });
  const page = await context.newPage();
  const errors = [];
  context.on('page', p => p.on('pageerror', error => errors.push(error.message)));
  page.on('pageerror', error => errors.push(error.message));
  for (const test of ['popup', 'export']) {
    // These repository fixtures are also standalone Playwright run-code functions.
    const code = await readFile('tests/' + test + '-regression.js', 'utf8');
    const { default: run } = await import('data:text/javascript,' + encodeURIComponent('export default (\n' + code + '\n)'));
    const result = await run(page);
    console.log(test, result.passed, '/', result.total);
    assert.deepEqual(result.results.filter(item => !item.pass), []);
  }
  await runEdgeChecks(page);
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
