/**
 * The runtime asset system (ARCHITECTURE §18): loads registry assets by id through one ref-counted
 * cache, preloads groups with byte-weighted progress, and disposes GPU resources once nothing has
 * held an asset for the grace period.
 */
import type { Texture } from 'three/webgpu';
import { RepeatWrapping } from 'three/webgpu';
import type { RefCacheStats, Timers } from './cache';
import { createRefCache } from './cache';
import type { AssetLoaders, LoadedFont, LoadedModel } from './loaders';
import { disposeFont, disposeModel } from './loaders';
import type { AssetRegistry, TextureMapName } from './registry';

export type LoadedTextureSet = {
  readonly maps: Readonly<Partial<Record<TextureMapName, Texture>>>;
  /** Real-world size of one tile in metres. */
  readonly sizeM?: number;
};

export type LoadedAsset =
  | { readonly type: 'texture'; readonly set: LoadedTextureSet }
  | { readonly type: 'model'; readonly model: LoadedModel }
  | { readonly type: 'hdri'; readonly texture: Texture }
  | { readonly type: 'audio'; readonly bytes: ArrayBuffer }
  | { readonly type: 'font'; readonly font: LoadedFont };

export type AssetSystemOptions<Id extends string> = {
  readonly registry: AssetRegistry<Id>;
  readonly loaders: AssetLoaders;
  /** How long unreferenced assets stay in memory. */
  readonly graceMs: number;
  /** Anisotropic filtering for tiling texture sets. */
  readonly anisotropy: number;
  readonly timers?: Timers;
};

export type AssetStats = RefCacheStats & {
  /** Ids currently loaded, sorted. */
  readonly loaded: readonly string[];
  /** Estimated GPU memory of the loaded assets (from the registry). */
  readonly gpuBytes: number;
};

/** A preloaded group: holds a ref on each asset until released. */
export type GroupHandle = { readonly ids: readonly string[]; readonly release: () => void };

export type AssetSystem<Id extends string> = {
  readonly registry: AssetRegistry<Id>;
  acquire: (id: Id) => Promise<LoadedAsset>;
  acquireTextureSet: (id: Id) => Promise<LoadedTextureSet>;
  acquireModel: (id: Id) => Promise<LoadedModel>;
  acquireHdri: (id: Id) => Promise<Texture>;
  acquireFont: (id: Id) => Promise<LoadedFont>;
  release: (id: Id) => void;
  /** Loads every asset of a group; `onProgress` gets [0, 1] weighted by download size. */
  preloadGroup: (group: string, onProgress?: (progress: number) => void) => Promise<GroupHandle>;
  stats: () => AssetStats;
  dispose: () => void;
};

/** Byte-weighted progress in [0, 1]; an empty group is complete. Pure. */
export function groupProgress(loadedBytes: number, totalBytes: number): number {
  return totalBytes <= 0 ? 1 : Math.min(1, loadedBytes / totalBytes);
}

function disposeAsset(asset: LoadedAsset): void {
  switch (asset.type) {
    case 'texture':
      for (const t of Object.values(asset.set.maps)) t.dispose();
      return;
    case 'model':
      disposeModel(asset.model);
      return;
    case 'hdri':
      asset.texture.dispose();
      return;
    case 'audio':
      return; // plain bytes; garbage-collected
    case 'font':
      disposeFont(asset.font);
      return;
  }
}

export function createAssetSystem<Id extends string>(
  options: AssetSystemOptions<Id>,
): AssetSystem<Id> {
  const { registry, loaders, anisotropy } = options;

  async function load(id: Id, signal: AbortSignal): Promise<LoadedAsset> {
    const record = registry.get(id);
    switch (record.type) {
      case 'texture': {
        const entries = Object.entries(record.maps) as [TextureMapName, string][]; // keys of maps
        const textures = await Promise.all(
          entries.map(([, path]) => loaders.texture(registry.url(path))),
        );
        const maps: Partial<Record<TextureMapName, Texture>> = {};
        entries.forEach(([name], i) => {
          const t = textures[i];
          if (t === undefined) return;
          // Texture sets tile across surfaces.
          t.wrapS = RepeatWrapping;
          t.wrapT = RepeatWrapping;
          t.anisotropy = anisotropy;
          maps[name] = t;
        });
        const set = record.sizeM === undefined ? { maps } : { maps, sizeM: record.sizeM };
        return { type: 'texture', set };
      }
      case 'model':
        return { type: 'model', model: await loaders.model(registry.url(record.url)) };
      case 'hdri':
        return { type: 'hdri', texture: await loaders.hdri(registry.url(record.url)) };
      case 'audio':
        return { type: 'audio', bytes: await loaders.audio(registry.url(record.url), signal) };
      case 'font': {
        const faces = record.faces.map((f) => ({ ...f, url: registry.url(f.url) }));
        return { type: 'font', font: await loaders.font(record.family, record.weight, faces) };
      }
    }
  }

  const cache = createRefCache<Id, LoadedAsset>({
    load,
    dispose: disposeAsset,
    graceMs: options.graceMs,
    ...(options.timers ? { timers: options.timers } : {}),
  });

  async function acquireAs<T extends LoadedAsset['type']>(
    id: Id,
    type: T,
  ): Promise<Extract<LoadedAsset, { type: T }>> {
    const actual = registry.get(id).type;
    if (actual !== type) throw new Error(`${id} is a ${actual}, not a ${type}`);
    const asset = await cache.acquire(id);
    return asset as Extract<LoadedAsset, { type: T }>; // the record's type decides the loader
  }

  return {
    registry,
    acquire: (id) => cache.acquire(id),
    acquireTextureSet: async (id) => (await acquireAs(id, 'texture')).set,
    acquireModel: async (id) => (await acquireAs(id, 'model')).model,
    acquireHdri: async (id) => (await acquireAs(id, 'hdri')).texture,
    acquireFont: async (id) => (await acquireAs(id, 'font')).font,
    release: (id) => cache.release(id),
    preloadGroup: async (group, onProgress) => {
      const ids = registry.group(group);
      const total = ids.reduce((n, id) => n + registry.get(id).bytes, 0);
      let loaded = 0;
      onProgress?.(groupProgress(0, total));
      const results = await Promise.allSettled(
        ids.map(async (id) => {
          await cache.acquire(id);
          loaded += registry.get(id).bytes;
          onProgress?.(groupProgress(loaded, total));
        }),
      );
      const failed = results.findIndex((r) => r.status === 'rejected');
      const held = ids.filter((_, i) => results[i]?.status === 'fulfilled');
      const release = (): void => {
        for (const id of held) cache.release(id);
      };
      const failure = results[failed];
      if (failure?.status === 'rejected') {
        release();
        throw new Error(`preload of group ${group} failed at ${ids[failed]}`, {
          cause: failure.reason,
        });
      }
      let released = false;
      return {
        ids,
        release: () => {
          if (released) return;
          released = true;
          release();
        },
      };
    },
    stats: () => {
      const loaded = cache
        .keys()
        .filter((id) => cache.peek(id) !== undefined)
        .sort();
      const gpuBytes = loaded.reduce((n, id) => {
        const r = registry.get(id);
        return n + (r.type === 'audio' || r.type === 'font' ? 0 : r.gpuBytes);
      }, 0);
      return { ...cache.stats(), loaded, gpuBytes };
    },
    dispose: () => {
      cache.clear();
      loaders.dispose();
    },
  };
}
