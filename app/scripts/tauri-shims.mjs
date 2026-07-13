// Post-build step for the DESKTOP bundle only (invoked by `npm run build:desktop`).
//
// The pure-web build stays tauri-free: the desktop VaultAdapter seam
// (src/core/vault/tauri-adapter.ts, src/platform/desktop.ts) reaches the native
// side through VARIABLE-specifier dynamic imports so neither Vite nor tsc bundles
// @tauri-apps/* into the web app. Inside WebView2, those bare specifiers need to
// resolve — so here we:
//   1. esbuild-bundle each Tauri entry point into a self-contained ESM file under
//      dist/tauri/, and
//   2. inject an <script type="importmap"> into dist/index.html mapping the bare
//      specifiers to those files (relative URLs → works at the tauri.localhost root).
//
// In a plain browser this import map is inert (isTauri() is false, so the modules
// are never imported); it only ever activates inside the packaged desktop app.
import { build } from 'esbuild';
import { readFileSync, writeFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const appDir = resolve(here, '..');
const distDir = resolve(appDir, 'dist');
const outDir = resolve(distDir, 'tauri');
mkdirSync(outDir, { recursive: true });

// Desktop bundle only: drop sourcemaps — tauri's codegen embeds EVERYTHING in
// dist/ into the binary, and ~6.4 MB of .map files have no place in an installer.
let stripped = 0;
for (const dirent of readdirSync(distDir, { recursive: true, withFileTypes: true })) {
  if (dirent.isFile() && dirent.name.endsWith('.map')) {
    rmSync(join(dirent.parentPath ?? dirent.path, dirent.name));
    stripped += 1;
  }
}
if (stripped > 0) console.log(`[tauri-shims] stripped ${stripped} sourcemap file(s) from dist/`);

const entries = {
  core: '@tauri-apps/api/core',
  event: '@tauri-apps/api/event',
  fs: '@tauri-apps/plugin-fs',
  dialog: '@tauri-apps/plugin-dialog',
};

for (const [name, spec] of Object.entries(entries)) {
  await build({
    stdin: { contents: `export * from '${spec}';`, resolveDir: appDir, loader: 'js' },
    bundle: true,
    format: 'esm',
    minify: true,
    legalComments: 'none',
    logLevel: 'silent',
    outfile: resolve(outDir, `${name}.js`),
  });
}

const importmap = {
  imports: {
    '@tauri-apps/api/core': './tauri/core.js',
    '@tauri-apps/api/event': './tauri/event.js',
    '@tauri-apps/plugin-fs': './tauri/fs.js',
    '@tauri-apps/plugin-dialog': './tauri/dialog.js',
  },
};

const indexPath = resolve(distDir, 'index.html');
let html = readFileSync(indexPath, 'utf8');
if (!html.includes('type="importmap"')) {
  const tag = `<script type="importmap">${JSON.stringify(importmap)}</script>`;
  html = html.replace('</head>', `    ${tag}\n  </head>`);
  writeFileSync(indexPath, html);
}
console.log('[tauri-shims] emitted dist/tauri/{core,event,fs,dialog}.js + import map');
