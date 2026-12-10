import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { siteHeaders } from './scripts/build/pages-headers.ts';
import { releaseSourcemaps } from './scripts/build/release-sourcemaps.ts';
import { serviceWorker } from './scripts/build/service-worker.ts';
import { thirdPartyLicenses } from './scripts/build/third-party-licenses.ts';
import { versionCssAssetUrls } from './scripts/build/version-css-urls.ts';
import { ASSETS } from './src/generated/assets.ts';

const src = (dir: string): string => fileURLToPath(new URL(`./src/${dir}`, import.meta.url));

/** `<package version>+<short commit>` for `__DS__.version` and bug reports. */
function appVersion(): string {
  const pkg: unknown = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));
  const version =
    typeof pkg === 'object' && pkg !== null && 'version' in pkg && typeof pkg.version === 'string'
      ? pkg.version
      : '0.0.0';
  try {
    return `${version}+${execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim()}`;
  } catch {
    return version; // building outside a git checkout
  }
}

// P19.3: the shipped packages' license texts, gathered from the main bundle and the workers'.
const licenses = thirdPartyLicenses(fileURLToPath(new URL('./node_modules', import.meta.url)));

const version = appVersion();

export default defineConfig({
  // Relative (P19.1, ADR-0026): one build runs at a site's root or under any path. Asset and
  // worker URLs resolve against `import.meta.url` or the page, never an absolute `/`.
  base: './',
  plugins: [
    react(),
    releaseSourcemaps(),
    // P19.1b: CSS's `url(/assets/…)` carries the file's content hash, as the registry's URLs do.
    versionCssAssetUrls(fileURLToPath(new URL('./public', import.meta.url))),
    licenses.main(),
    // P19.4: sw.js, the offline cache (the shell at install, assets as they're fetched).
    serviceWorker({ version, registry: ASSETS }),
  ],
  define: {
    __APP_VERSION__: JSON.stringify(version),
  },
  resolve: {
    alias: [
      { find: /^@app\//, replacement: `${src('app')}/` },
      { find: /^@ui\//, replacement: `${src('ui')}/` },
      { find: /^@engine\//, replacement: `${src('engine')}/` },
      { find: /^@game\//, replacement: `${src('game')}/` },
      { find: /^@content\//, replacement: `${src('content')}/` },
      { find: /^@workers\//, replacement: `${src('workers')}/` },
      { find: /^@generated\//, replacement: `${src('generated')}/` },
    ],
  },
  // The deployed site's headers (`public/_headers`, P19.2), CSP included: e2e and the perf tools
  // run the built game under them. Not in dev, whose inline React-refresh preamble the CSP refuses.
  preview: {
    headers: siteHeaders(fileURLToPath(new URL('./public/_headers', import.meta.url))),
  },
  worker: {
    format: 'es',
    plugins: () => [licenses.worker()],
  },
  build: {
    target: 'es2024',
  },
});
