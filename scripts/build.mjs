import { build } from 'esbuild';
import { readFile, writeFile } from 'node:fs/promises';

const manifest = JSON.parse(await readFile('manifest.json', 'utf8'));
const result = await build({
  entryPoints: ['src/content.js'],
  bundle: true,
  format: 'iife',
  charset: 'utf8',
  target: 'chrome100',
  banner: { js: '// Generated from src/content.js by npm run build. Edit the source modules.' },
  define: { __WEB2PDF_VERSION__: JSON.stringify(manifest.version) },
  write: false
});
const bundle = result.outputFiles[0].text;
if (process.argv.includes('--check')) {
  if ((await readFile('content.js', 'utf8')).replaceAll('\r\n', '\n') !== bundle) {
    throw new Error('content.js is out of date. Run npm run build.');
  }
} else {
  await writeFile('content.js', bundle);
}
