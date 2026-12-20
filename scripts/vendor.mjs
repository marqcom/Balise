import { copyFileSync, mkdirSync } from 'node:fs';
const out = 'ui/vendor';
mkdirSync(out, { recursive: true });
mkdirSync('ui/fonts', { recursive: true });
const files = {
  'node_modules/@xterm/xterm/lib/xterm.js': 'vendor/xterm.js',
  'node_modules/@xterm/xterm/css/xterm.css': 'vendor/xterm.css',
  'node_modules/@xterm/addon-fit/lib/addon-fit.js': 'vendor/addon-fit.js',
  'node_modules/@xterm/addon-web-links/lib/addon-web-links.js': 'vendor/addon-web-links.js',
  'node_modules/@xterm/addon-unicode11/lib/addon-unicode11.js': 'vendor/addon-unicode11.js',
  'node_modules/@xterm/addon-webgl/lib/addon-webgl.js': 'vendor/addon-webgl.js',
  'node_modules/mermaid/dist/mermaid.min.js': 'vendor/mermaid.min.js',
  'node_modules/marked/lib/marked.umd.js': 'vendor/marked.umd.js',
  'node_modules/dompurify/dist/purify.min.js': 'vendor/purify.min.js',
  'node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2': 'fonts/Geist-Variable.woff2',
  'node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2': 'fonts/GeistMono-Variable.woff2',
};
for (const [src, dst] of Object.entries(files)) { copyFileSync(src, `ui/${dst}`); console.log('ok', dst); }
