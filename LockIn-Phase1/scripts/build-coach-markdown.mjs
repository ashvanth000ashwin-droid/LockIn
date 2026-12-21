import { build } from 'esbuild';
import { fileURLToPath } from 'node:url';

await build({
  entryPoints: [fileURLToPath(new URL('../lib/coach-markdown-browser.mjs', import.meta.url))],
  outfile: fileURLToPath(new URL('../public/lockin/coach-markdown.bundle.mjs', import.meta.url)),
  bundle: true,
  platform: 'browser',
  format: 'esm',
  target: 'es2022',
  minify: true,
  legalComments: 'inline',
});
