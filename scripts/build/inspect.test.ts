import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assetRefs,
  htmlReferences,
  initialGraph,
  inspectBuild,
  secretValues,
  staticImports,
} from './inspect.ts';

describe('staticImports', () => {
  it('finds static imports and skips dynamic ones', () => {
    const code =
      'import{a as b}from"./client-1.js";import"./side-2.js";' +
      'const g=()=>import(`./GameRoot-3.js`);export{x}from"../up-4.js";';
    expect(staticImports(code)).toEqual(['./client-1.js', './side-2.js', '../up-4.js']);
  });

  it('ignores bare and absolute specifiers', () => {
    expect(staticImports('import"three";import"/abs.js";')).toEqual([]);
  });
});

describe('htmlReferences', () => {
  it('lists scripts, preloads and styles, not data: URLs', () => {
    const html =
      '<link rel="icon" href="data:," /><script type="module" crossorigin src="./assets/index-1.js"></script>' +
      '<link rel="modulepreload" crossorigin href="./assets/client-2.js"><link rel="stylesheet" href="./assets/index-3.css">';
    expect(htmlReferences(html)).toEqual([
      './assets/index-1.js',
      './assets/client-2.js',
      './assets/index-3.css',
    ]);
  });
});

describe('initialGraph', () => {
  it('follows static imports from index.html, not dynamic ones', () => {
    const files: Record<string, string> = {
      'assets/index.js': 'import"./a.js";const d=()=>import(`./debug.js`);',
      'assets/a.js': 'import{x}from"./b.js";',
      'assets/b.js': 'export const x=1;',
      'assets/debug.js': 'leva__panel',
    };
    const html = '<script type="module" src="./assets/index.js"></script>';
    expect(initialGraph(html, (path) => files[path])).toEqual([
      'assets/a.js',
      'assets/b.js',
      'assets/index.js',
    ]);
  });
});

describe('assetRefs', () => {
  it('finds asset-build URLs with and without a hash, once each', () => {
    const code =
      'a="assets/models/props/x.glb?v=0123456789ab";b="assets/textures/t-01/orm.ktx2";' +
      'c="assets/models/props/x.glb?v=0123456789ab";d="./assets/index-1.js";e="assets/fonts/f/latin.woff2?v=ab"';
    expect(assetRefs(code)).toEqual([
      { path: 'assets/models/props/x.glb', hash: '0123456789ab' },
      { path: 'assets/textures/t-01/orm.ktx2', hash: undefined },
      { path: 'assets/fonts/f/latin.woff2', hash: 'ab' },
    ]);
  });
});

describe('secretValues', () => {
  it('keeps values long enough to be secrets', () => {
    expect(secretValues('A=short\nB=abcdefghijklmnop\n# c\nC=\n')).toEqual([
      { name: 'B', value: 'abcdefghijklmnop' },
    ]);
  });
});

describe('inspectBuild', () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  function build(files: Record<string, string>): string {
    const dir = mkdtempSync(join(tmpdir(), 'ds-inspect-'));
    roots.push(dir);
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(dir, path, '..'), { recursive: true });
      writeFileSync(join(dir, path), text);
    }
    return dir;
  }

  // sha256('glb') starts 8bc31540bd10 (the fixture's model file).
  const good = {
    'index.html': '<script type="module" src="./assets/index.js"></script>',
    'assets/index.js':
      'const v="1.0.0+abc1234";const m="assets/models/props/x.glb?v=8bc31540bd10";' +
      'const p=()=>import(`./DebugPanel.js`);const s=()=>import(`./stats.js`);',
    'assets/models/props/x.glb': 'glb',
    'third-party-licenses.txt': 'header\nthree 0.186.1\nLicense: MIT\n\nT\n',
    'assets/DebugPanel.js': '".leva__panel__dragged"',
    'assets/stats.js': 'console.warn(`stats-gl: pool`)',
  };

  it('passes a clean build', () => {
    const checks = inspectBuild(build(good), undefined);
    expect(checks.filter(({ ok }) => !ok)).toEqual([]);
    expect(checks.map(({ name }) => name)).toContain('leva loads only on demand');
  });

  it('fails on a served map, an absolute URL, a static debug import, a stale asset and a leaked secret', () => {
    const dir = build({
      ...good,
      'index.html': '<script type="module" src="/assets/index.js"></script>',
      'assets/index.js': `import"./DebugPanel.js";${good['assets/index.js']}const k="sk_0123456789abcdef";`,
      'assets/index.js.map': '{}',
      'assets/models/props/x.glb': 'a newer glb',
    });
    const env = join(dir, '..', `${dir.split('/').pop()}.env`);
    writeFileSync(env, 'ELEVENLABS_API_KEY=sk_0123456789abcdef\n');
    roots.push(env);
    const failed = inspectBuild(dir, env)
      .filter(({ ok }) => !ok)
      .map(({ name, detail }) => `${name}: ${detail}`);
    expect(failed).toEqual([
      expect.stringMatching(/^no sourcemaps served: 1 \.map files/),
      expect.stringMatching(/^index.html uses relative URLs: not relative: \/assets\/index.js/),
      expect.stringMatching(/^leva loads only on demand: statically loaded: assets\/DebugPanel.js/),
      'asset URLs carry their content hash: 1 of 1 unversioned, stale or missing: assets/models/props/x.glb?v=8bc31540bd10',
      'no secrets from .env.local: found the value of ELEVENLABS_API_KEY',
    ]);
  });
});
