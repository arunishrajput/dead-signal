import { describe, expect, it } from 'vitest';
import { checkFile, extractImports, layerOf, resolveTarget } from './check-layers.ts';

describe('extractImports', () => {
  it('finds static, multi-line, re-export and dynamic imports with line numbers', () => {
    const src = [
      "import { a } from '@engine/core/a';",
      'import {',
      '  b,',
      '  c,',
      "} from '../b';",
      "export * from './c';",
      "import './side-effect';",
      "const lazy = () => import('@game/lazy');",
    ].join('\n');
    expect(extractImports(src)).toEqual([
      { specifier: '@engine/core/a', typeOnly: false, line: 1 },
      { specifier: '../b', typeOnly: false, line: 2 },
      { specifier: './c', typeOnly: false, line: 6 },
      { specifier: './side-effect', typeOnly: false, line: 7 },
      { specifier: '@game/lazy', typeOnly: false, line: 8 },
    ]);
  });

  it('marks only `import type` / `export type` as type-only, not inline type specifiers', () => {
    const src = [
      "import type { A } from 'a';",
      "export type { B } from 'b';",
      "import { type C } from 'c';",
    ].join('\n');
    expect(extractImports(src).map((r) => r.typeOnly)).toEqual([true, true, false]);
  });

  it('ignores declarations, import.meta and imports mentioned in comments', () => {
    const src = [
      "export const fromX = 'not an import';",
      'export function f(): string { return "x"; }',
      'const url = import.meta.url;',
      "// lazy-load with import('@ui/menu') later",
      " * or import('@app/x') in a block comment",
    ].join('\n');
    expect(extractImports(src)).toEqual([]);
  });
});

describe('layerOf', () => {
  it('maps folders to layers and src-root files to app', () => {
    expect(layerOf('engine/core/scheduler.ts')).toBe('engine');
    expect(layerOf('main.tsx')).toBe('app');
    expect(layerOf('misc/x.ts')).toBeUndefined();
  });
});

describe('resolveTarget', () => {
  it('resolves aliases, relative paths, packages, builtins and assets', () => {
    expect(resolveTarget('game/a.ts', '@engine/core/x')).toEqual({
      kind: 'local',
      path: 'engine/core/x',
    });
    expect(resolveTarget('game/world/a.ts', '../../content/items')).toEqual({
      kind: 'local',
      path: 'content/items',
    });
    expect(resolveTarget('main.tsx', '../scripts/x')).toEqual({ kind: 'outside' });
    expect(resolveTarget('engine/a.ts', '@react-three/fiber')).toEqual({
      kind: 'package',
      name: '@react-three/fiber',
    });
    expect(resolveTarget('engine/a.ts', 'three/tsl')).toEqual({ kind: 'package', name: 'three' });
    expect(resolveTarget('engine/a.ts', 'node:fs')).toEqual({ kind: 'builtin' });
    expect(resolveTarget('game/a.ts', './w.worker.ts?worker')).toEqual({
      kind: 'local',
      path: 'game/w.worker.ts',
    });
  });
});

describe('checkFile', () => {
  const reasons = (path: string, src: string): string[] =>
    checkFile(path, src).map((v) => v.reason);

  it('rejects engine importing game, ui, app or content', () => {
    const src = [
      "import { g } from '@game/x';",
      "import { u } from '../../ui/y';",
      "import { a } from '@app/z';",
      "import { c } from '@content/items';",
    ].join('\n');
    expect(checkFile('engine/core/a.ts', src)).toHaveLength(4);
  });

  it('allows engine to import engine and any package', () => {
    const src = "import { x } from './b';\nimport { WebGPURenderer } from 'three/webgpu';";
    expect(checkFile('engine/render/a.ts', src)).toEqual([]);
  });

  it('allows content only zod at runtime, and engine as types only', () => {
    expect(reasons('content/items/a.ts', "import { z } from 'zod';")).toEqual([]);
    expect(reasons('content/items/a.ts', "import type { Vec3 } from '@engine/core/math';")).toEqual(
      [],
    );
    expect(reasons('content/items/a.ts', "import { clamp } from '@engine/core/math';")).toEqual([
      'content must not import engine (type-only imports are allowed)',
    ]);
    expect(reasons('content/items/a.ts', "import { Vector3 } from 'three';")).toEqual([
      'content may only import these packages: zod',
    ]);
  });

  it('rejects game importing ui or app', () => {
    expect(checkFile('game/player/a.ts', "import { Hud } from '@ui/Hud';")).toHaveLength(1);
    expect(checkFile('game/player/a.ts', "import type { App } from '@app/App';")).toHaveLength(1);
  });

  it('lets ui import engine for types only', () => {
    expect(checkFile('ui/Hud.tsx', "import type { Snapshot } from '@engine/debug/x';")).toEqual([]);
    expect(checkFile('ui/Hud.tsx', "import { snapshot } from '@engine/debug/x';")).toHaveLength(1);
  });

  it('lets workers import engine/procgen but not the rest of engine at runtime', () => {
    expect(
      checkFile('workers/chunkgen.worker.ts', "import { rng } from '@engine/procgen/rng';"),
    ).toEqual([]);
    expect(
      checkFile('workers/chunkgen.worker.ts', "import { bus } from '@engine/core/events';"),
    ).toHaveLength(1);
  });

  it('rejects Node built-ins and files outside known layers', () => {
    expect(reasons('game/a.ts', "import { readFileSync } from 'node:fs';")).toEqual([
      'src/ is browser code: Node built-ins are not allowed',
    ]);
    expect(reasons('misc/a.ts', '')).toEqual(['file is not inside a known layer folder']);
  });
});
