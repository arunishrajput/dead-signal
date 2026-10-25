import { ASSET_TUNING } from '@content/tuning/assets';
import type { AssetSystem } from '@engine/assets';
import { createAssetRegistry, createAssetSystem, createThreeLoaders } from '@engine/assets';
import type { AssetId } from '@generated/assets';
import { ASSETS } from '@generated/assets';

export type GameAssets = AssetSystem<AssetId>;

/** The game's asset system over the generated registry, served from the site base. */
export function createGameAssets(renderer: unknown): GameAssets {
  const base = import.meta.env.BASE_URL;
  return createAssetSystem({
    registry: createAssetRegistry(ASSETS, base),
    loaders: createThreeLoaders(renderer),
    graceMs: ASSET_TUNING.graceMs,
    anisotropy: ASSET_TUNING.anisotropy,
  });
}
