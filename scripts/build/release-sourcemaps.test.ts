import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { moveSourcemaps } from './release-sourcemaps.ts';

describe('moveSourcemaps', () => {
  const roots: string[] = [];
  afterEach(() => {
    for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
  });

  function tree(): { outDir: string; mapsDir: string } {
    const root = mkdtempSync(join(tmpdir(), 'ds-maps-'));
    roots.push(root);
    const outDir = join(root, 'dist');
    mkdirSync(join(outDir, 'assets'), { recursive: true });
    writeFileSync(join(outDir, 'index.html'), '<html></html>');
    writeFileSync(join(outDir, 'assets/main.js'), 'code');
    writeFileSync(join(outDir, 'assets/main.js.map'), '{"main":1}');
    writeFileSync(join(outDir, 'assets/x.worker.js.map'), '{"worker":1}');
    return { outDir, mapsDir: `${outDir}-sourcemaps` };
  }

  it('moves every map to the same relative path and leaves the rest', () => {
    const { outDir, mapsDir } = tree();
    expect(moveSourcemaps(outDir, mapsDir)).toEqual([
      'assets/main.js.map',
      'assets/x.worker.js.map',
    ]);
    expect(existsSync(join(outDir, 'assets/main.js.map'))).toBe(false);
    expect(readFileSync(join(mapsDir, 'assets/main.js.map'), 'utf8')).toBe('{"main":1}');
    expect(existsSync(join(outDir, 'assets/main.js'))).toBe(true);
    expect(existsSync(join(outDir, 'index.html'))).toBe(true);
  });

  it("replaces an earlier build's maps", () => {
    const { outDir, mapsDir } = tree();
    mkdirSync(mapsDir, { recursive: true });
    writeFileSync(join(mapsDir, 'stale.js.map'), '{}');
    moveSourcemaps(outDir, mapsDir);
    expect(existsSync(join(mapsDir, 'stale.js.map'))).toBe(false);
  });
});
