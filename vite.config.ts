import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const src = (dir: string): string => fileURLToPath(new URL(`./src/${dir}`, import.meta.url));

export default defineConfig({
  plugins: [react()],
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
