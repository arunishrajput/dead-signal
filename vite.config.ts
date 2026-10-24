import { execSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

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

export default defineConfig({
  plugins: [react()],
  define: {
    __APP_VERSION__: JSON.stringify(appVersion()),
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
  worker: {
    format: 'es',
  },
  build: {
    target: 'es2024',
  },
});
