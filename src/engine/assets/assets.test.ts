import {
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  RepeatWrapping,
  Texture,
} from 'three/webgpu';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAssetSystem, groupProgress } from './assets';
import type { AssetLoaders, LoadedModel } from './loaders';
import { lodLevels } from './loaders';
import type { AssetRecord } from './registry';
import { createAssetRegistry } from './registry';

const TABLE = {
  'tex/floor-01': {
    type: 'texture',
    group: 'world-core',
    bytes: 3000,
    gpuBytes: 4000,
    maps: {
      albedo: 'assets/textures/floor-01/albedo.ktx2',
      orm: 'assets/textures/floor-01/orm.ktx2',
    },
    sizeM: 2,
  },
  'mdl/drum-01': {
    type: 'model',
    group: 'world-core',
    bytes: 1000,
    gpuBytes: 500,
    url: 'assets/models/props/drum-01.glb',
    lodTris: [100],
  },
  'hdri/night-01': {
    type: 'hdri',
    group: 'dev',
    bytes: 10,
    gpuBytes: 80,
    url: 'assets/hdri/night-01.ktx2',
  },
  'font/sign-01': {
    type: 'font',
    group: 'dev',
    bytes: 200,
    family: 'Sign',
    weight: 700,
    faces: [
      { url: 'assets/fonts/sign-01/latin.woff2', unicodeRange: 'U+0000-00FF' },
      { url: 'assets/fonts/sign-01/devanagari.woff2', unicodeRange: 'U+0900-097F' },
    ],
  },
} as const satisfies Record<string, AssetRecord>;

function fakeLoaders(opts: { failModel?: boolean } = {}) {
  const textures: Texture[] = [];
  const urls: string[] = [];
  const geometry = new BoxGeometry();
  const loaders: AssetLoaders = {
    texture: async (url) => {
      urls.push(url);
      const t = new Texture();
      textures.push(t);
      return t;
    },
    hdri: async (url) => {
      urls.push(url);
      return new Texture();
    },
    model: async (url): Promise<LoadedModel> => {
      urls.push(url);
      if (opts.failModel) throw new Error('404');
      const scene = new Group();
      scene.add(new Mesh(geometry, new MeshStandardNodeMaterial()));
      return { scene, lods: [scene], animations: [] };
    },
    audio: async () => new ArrayBuffer(0),
    font: async (family, weight, faces) => {
      urls.push(...faces.map((f) => `${f.url} ${f.unicodeRange}`));
      return { family, weight, faces: [] };
    },
    dispose: vi.fn(),
  };
  return { loaders, textures, urls, geometry };
}

function setup(opts: { failModel?: boolean } = {}) {
  const fake = fakeLoaders(opts);
  const registry = createAssetRegistry(TABLE, '/ds/');
  const system = createAssetSystem({
    registry,
    loaders: fake.loaders,
    graceMs: 100,
    anisotropy: 8,
  });
  return { system, registry, ...fake };
}

describe('asset registry', () => {
  it('lists ids and groups and resolves URLs against the base', () => {
    const registry = createAssetRegistry(TABLE, '/ds');
    expect(registry.ids).toEqual(['font/sign-01', 'hdri/night-01', 'mdl/drum-01', 'tex/floor-01']);
    expect(registry.group('world-core')).toEqual(['mdl/drum-01', 'tex/floor-01']);
    expect(registry.groups()).toEqual(['dev', 'world-core']);
    expect(registry.url('assets/hdri/night-01.ktx2')).toBe('/ds/assets/hdri/night-01.ktx2');
    expect(registry.has('mdl/drum-01')).toBe(true);
    expect(registry.has('mdl/nope-01')).toBe(false);
  });
});

describe('asset system', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads a texture set as tiling textures with the tile size', async () => {
    const { system, urls } = setup();
    const set = await system.acquireTextureSet('tex/floor-01');
    expect(urls).toEqual([
      '/ds/assets/textures/floor-01/albedo.ktx2',
      '/ds/assets/textures/floor-01/orm.ktx2',
    ]);
    expect(Object.keys(set.maps)).toEqual(['albedo', 'orm']);
    expect(set.maps.albedo?.wrapS).toBe(RepeatWrapping);
    expect(set.maps.orm?.anisotropy).toBe(8);
    expect(set.sizeM).toBe(2);
  });

  it('loads a font as one face per subset, with its ranges, and no GPU memory', async () => {
    const { system, urls } = setup();
    const font = await system.acquireFont('font/sign-01');
    expect(font).toMatchObject({ family: 'Sign', weight: 700 });
    expect(urls).toEqual([
      '/ds/assets/fonts/sign-01/latin.woff2 U+0000-00FF',
      '/ds/assets/fonts/sign-01/devanagari.woff2 U+0900-097F',
    ]);
    expect(system.stats()).toMatchObject({ loaded: ['font/sign-01'], gpuBytes: 0 });
  });

  it('refuses to load an asset as the wrong type', async () => {
    const { system } = setup();
    await expect(system.acquireModel('tex/floor-01')).rejects.toThrow(
      'tex/floor-01 is a texture, not a model',
    );
  });

  it('disposes GPU resources once the last holder is gone', async () => {
    const { system, textures, geometry } = setup();
    const disposed = vi.fn();
    geometry.addEventListener('dispose', disposed);
    await system.acquireTextureSet('tex/floor-01');
    await system.acquireModel('mdl/drum-01');
    expect(system.stats()).toMatchObject({
      loaded: ['mdl/drum-01', 'tex/floor-01'],
      gpuBytes: 4500,
      refs: 2,
    });

    system.release('tex/floor-01');
    system.release('mdl/drum-01');
    const texDisposed = vi.fn();
    for (const t of textures) t.addEventListener('dispose', texDisposed);
    await vi.advanceTimersByTimeAsync(100);
    expect(texDisposed).toHaveBeenCalledTimes(2);
    expect(disposed).toHaveBeenCalledTimes(1);
    expect(system.stats()).toMatchObject({ loaded: [], gpuBytes: 0, entries: 0 });
  });

  it('preloads a group with byte-weighted progress and releases it as one', async () => {
    const { system } = setup();
    const progress: number[] = [];
    const handle = await system.preloadGroup('world-core', (p) => progress.push(p));
    expect(handle.ids).toEqual(['mdl/drum-01', 'tex/floor-01']);
    // The drum (1000 B) resolves before the two-map texture set (3000 B).
    expect(progress).toEqual([0, 0.25, 1]);
    expect(system.stats().refs).toBe(2);
    handle.release();
    handle.release(); // idempotent
    expect(system.stats().refs).toBe(0);
  });

  it('releases what it got when part of a group fails', async () => {
    const { system } = setup({ failModel: true });
    await expect(system.preloadGroup('world-core')).rejects.toThrow(
      /group world-core failed at mdl\/drum-01/,
    );
    expect(system.stats().refs).toBe(0);
  });

  it('frees everything and the loaders on dispose', async () => {
    const { system, loaders } = setup();
    await system.acquireHdri('hdri/night-01');
    system.dispose();
    expect(system.stats().entries).toBe(0);
    expect(loaders.dispose).toHaveBeenCalled();
  });

  it('computes progress safely for empty groups', () => {
    expect(groupProgress(0, 0)).toBe(1);
    expect(groupProgress(5, 10)).toBe(0.5);
    expect(groupProgress(20, 10)).toBe(1);
  });
});

describe('lodLevels', () => {
  it('orders LOD children numerically and falls back to the scene', () => {
    const scene = new Group();
    for (const name of ['LOD10', 'LOD2', 'LOD0', 'extra']) {
      const g = new Group();
      g.name = name;
      scene.add(g);
    }
    expect(lodLevels(scene).map((l) => l.name)).toEqual(['LOD0', 'LOD2', 'LOD10']);
    const plain = new Group();
    expect(lodLevels(plain)).toEqual([plain]);
  });
});
