import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { useRenderer } from '@engine/render/useRenderer';
import type { ReactElement, ReactNode } from 'react';
import { createContext, use, useEffect, useState } from 'react';
import type { GameAssets } from './game-assets';
import { createGameAssets } from './game-assets';

const AssetsContext = createContext<GameAssets | null>(null);

/**
 * Owns the asset system for this renderer (inside the Canvas: the KTX2 transcoder targets what
 * the renderer supports) and disposes every asset with it. Children mount once it exists.
 */
export function AssetProvider({ children }: { readonly children: ReactNode }): ReactElement | null {
  const renderer = useRenderer();
  const [assets, setAssets] = useState<GameAssets | null>(null);
  useEffect(() => {
    const system = createGameAssets(renderer);
    setAssets(system);
    const removers = [
      exposeDebugState('assets', () => system.stats()),
      exposeDebug('assets', {
        ids: () => system.registry.ids,
        stats: () => system.stats(),
        preload: async (group: string) => (await system.preloadGroup(group)).ids,
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      system.dispose();
    };
  }, [renderer]);
  if (assets === null) return null;
  return <AssetsContext value={assets}>{children}</AssetsContext>;
}

export function useAssets(): GameAssets {
  const assets = use(AssetsContext);
  if (assets === null) throw new Error('useAssets() outside <AssetProvider>');
  return assets;
}
