import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { registryUrls, renderServiceWorker, shellFiles, swManifest } from './service-worker.ts';

describe('shellFiles', () => {
  it('takes the root, the root files and the bundle’s code, not the worker itself', () => {
    expect(
      shellFiles([
        'assets/index-1.js',
        'index.html',
        'assets/index-2.css',
        'assets/basis-3.wasm',
        'sw.js',
        'third-party-licenses.txt',
        'assets/index-1.js',
      ]),
    ).toEqual([
      './',
      'credits.json',
      'third-party-licenses.txt',
      'assets/basis-3.wasm',
      'assets/index-1.js',
      'assets/index-2.css',
    ]);
  });
});

describe('registryUrls', () => {
  it('collects every kind of URL once, sorted, leaving out the viewer’s', () => {
    expect(
      registryUrls({
        a: { group: 'world-core', url: 'assets/models/a.glb?v=1' },
        b: {
          group: 'world-core',
          maps: { albedo: 'assets/textures/b/albedo.ktx2?v=2', orm: undefined },
        },
        c: { group: 'world-core', faces: [{ url: 'assets/fonts/c/latin.woff2?v=3' }] },
        d: { group: 'world-core', url: 'assets/models/a.glb?v=1' },
        e: { group: 'dev', url: 'assets/models/viewer-only.glb?v=4' },
      }),
    ).toEqual([
      'assets/fonts/c/latin.woff2?v=3',
      'assets/models/a.glb?v=1',
      'assets/textures/b/albedo.ktx2?v=2',
    ]);
  });
});

describe('swManifest', () => {
  it('names the shell cache by its contents, not only the version', () => {
    const a = swManifest('1.0.0+abc', ['./', 'assets/index-1.js'], ['assets/x.glb?v=1']);
    const b = swManifest('1.0.0+abc', ['./', 'assets/index-2.js'], ['assets/x.glb?v=1']);
    expect(a.cache).toMatch(/^[0-9a-f]{12}$/);
    expect(b.cache).not.toBe(a.cache);
    expect(swManifest(a.version, a.shell, a.assets).cache).toBe(a.cache);
  });
});

describe('renderServiceWorker', () => {
  it('declares the manifest before the template', () => {
    const template = readFileSync(join(import.meta.dirname, 'sw.template.js'), 'utf8');
    const source = renderServiceWorker(
      { version: '1.0.0+abc', cache: 'c', shell: ['./'], assets: [] },
      template,
    );
    expect(
      source.startsWith(
        'const MANIFEST = {"version":"1.0.0+abc","cache":"c","shell":["./"],"assets":[]};\n',
      ),
    ).toBe(true);
    expect(source).toContain("self.addEventListener('fetch'");
  });
});
