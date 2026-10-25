import type { ScatterRules } from '@content/schemas/scatter.schema';
import type { Biome, WorldLayout } from '@content/schemas/world.schema';
import { GROUND_MATERIALS } from '@content/schemas/world.schema';
import type { GroundWeights, ScatterSpec, ScatterZoned } from '@engine/procgen';

/**
 * The engine's scatter spec for a world's rules (ARCHITECTURE §10.2, P5.2): per-biome values
 * become a default (the layout's default biome) plus one value per biome zone, in zone order, and
 * ground preferences become weights in `GROUND_MATERIALS` order. Plain data, posted to the chunk
 * workers with the terrain spec.
 */
export function scatterSpecOf(
  world: WorldLayout,
  rules: ScatterRules,
  seed: number = world.seed,
): ScatterSpec {
  const { biomes } = world;
  const zonedBy = (value: (biome: Biome) => number): ScatterZoned => ({
    default: value(biomes.default),
    zones: biomes.zones.map((zone) => value(zone.biome)),
  });
  return {
    seed,
    zones: biomes.zones.map((zone) => ({
      center: zone.center,
      radiusM: zone.radiusM,
      blendM: zone.blendM,
    })),
    exclusions: world.exclusions.map((e) => ({ center: e.center, radiusM: e.radiusM })),
    layers: rules.layers.map((layer) => ({
      id: layer.id,
      spacingM: layer.spacingM,
      density: zonedBy((biome) => layer.biomes[biome] ?? 0),
      ...(layer.height ? { height: layer.height } : {}),
      ...(layer.slope ? { slope: layer.slope } : {}),
      clearance: layer.clearance,
      avoid: layer.avoid,
      variants: layer.variants.map((variant) => ({
        id: variant.id,
        weight: zonedBy((biome) => variant.weight * (variant.biomes[biome] ?? 1)),
        ...(variant.height ? { height: variant.height } : {}),
        ...(variant.slope ? { slope: variant.slope } : {}),
        ...(variant.ground
          ? {
              ground: GROUND_MATERIALS.map(
                (m) => variant.ground?.[m] ?? 0,
              ) as unknown as GroundWeights,
            }
          : {}),
        scale: variant.scale,
      })),
    })),
  };
}
