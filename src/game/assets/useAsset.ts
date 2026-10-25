import type { LoadedModel, LoadedTextureSet } from '@engine/assets';
import { log } from '@engine/core/log';
import type { AssetId } from '@generated/assets';
import { useEffect, useState } from 'react';
import { useAssets } from './AssetProvider';
import type { GameAssets } from './game-assets';

const assetLog = log.logger('assets');

/**
 * Holds a ref on an asset while the component is mounted and returns it once loaded (`null`
 * before, or for a `null` id). Doesn't suspend: callers render a placeholder or nothing.
 */
function useAcquired<T>(
  id: AssetId | null,
  acquire: (a: GameAssets, id: AssetId) => Promise<T>,
): T | null {
  const assets = useAssets();
  const [loaded, setLoaded] = useState<{ readonly id: AssetId; readonly value: T } | null>(null);
  useEffect(() => {
    if (id === null) return;
    let live = true;
    // A failed acquire holds no ref, so it must not be released.
    let failed = false;
    acquire(assets, id).then(
      (value) => {
        if (live) setLoaded({ id, value });
      },
      (error: unknown) => {
        failed = true;
        assetLog.error(
          `failed to load ${id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      },
    );
    return () => {
      live = false;
      if (!failed) assets.release(id);
    };
  }, [assets, id, acquire]);
  return loaded !== null && loaded.id === id ? loaded.value : null;
}

const acquireModel = (a: GameAssets, id: AssetId): Promise<LoadedModel> => a.acquireModel(id);
const acquireTextureSet = (a: GameAssets, id: AssetId): Promise<LoadedTextureSet> =>
  a.acquireTextureSet(id);

export function useModel(id: AssetId | null): LoadedModel | null {
  return useAcquired(id, acquireModel);
}

export function useTextureSet(id: AssetId | null): LoadedTextureSet | null {
  return useAcquired(id, acquireTextureSet);
}

/**
 * Several texture sets at once (a list fixed for the component's life, e.g. a content constant):
 * one entry per id, each `null` until it loads (or if it failed).
 */
export function useTextureSets(ids: readonly AssetId[]): readonly (LoadedTextureSet | null)[] {
  const assets = useAssets();
  const key = ids.join('|');
  const [loaded, setLoaded] = useState<{
    readonly key: string;
    readonly sets: readonly (LoadedTextureSet | null)[];
  }>({ key, sets: ids.map(() => null) });
  useEffect(() => {
    let live = true;
    const list = key.split('|') as AssetId[];
    const held: AssetId[] = [];
    const sets: (LoadedTextureSet | null)[] = list.map(() => null);
    list.forEach((id, i) => {
      assets.acquireTextureSet(id).then(
        (set) => {
          // Landed after unmount: it holds a ref all the same.
          if (!live) {
            assets.release(id);
            return;
          }
          held.push(id);
          sets[i] = set;
          setLoaded({ key, sets: [...sets] });
        },
        (error: unknown) => {
          assetLog.error(
            `failed to load ${id}: ${error instanceof Error ? error.message : String(error)}`,
          );
        },
      );
    });
    return () => {
      live = false;
      for (const id of held) assets.release(id);
    };
  }, [assets, key]);
  return loaded.key === key ? loaded.sets : ids.map(() => null);
}
