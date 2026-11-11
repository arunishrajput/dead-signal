import type { FootprintsTuning } from '@content/tuning/footprints';
import { ROAD_TUNING } from '@content/tuning/roads';
import type { SurfaceId } from '@content/world/surfaces';
import { createTerrainFeatures } from '@engine/procgen';
import { createTerrainSurface } from '@game/world/terrain-surface';
import type { OpenWorld } from '@game/world/world-level';

type Rules = Pick<FootprintsTuning, 'surfaces' | 'minStrength'>;

/** Whether a surface ever takes a print (mud, forest floor, grass, gravel; never stone or wood). */
export function surfaceTakesPrints(surface: SurfaceId | null, rules: Rules): boolean {
  return surface !== null && rules.surfaces[surface] !== undefined;
}

/**
 * How strongly the ground takes a print (0–1; 0: none) at the weather's `wetness` (0–1): the
 * surface's rule (`FootprintSurfaceRule`), or 0 below `minStrength` (too dry to hold a print) and
 * on surfaces that never do. GDD §8.1: prints show in mud and on wet ground, not on dry ground,
 * asphalt or stone floors.
 */
export function printStrength(surface: SurfaceId | null, wetness: number, rules: Rules): number {
  if (surface === null) return 0;
  const rule = rules.surfaces[surface];
  if (!rule) return 0;
  const w = Math.min(1, Math.max(0, wetness));
  const span = rule.full - rule.from;
  const t = span > 0 ? Math.min(1, Math.max(0, (w - rule.from) / span)) : w >= rule.from ? 1 : 0;
  const s = rule.dry + (rule.wet - rule.dry) * t * t * (3 - 2 * t);
  return s >= rules.minStrength ? Math.min(1, s) : 0;
}

/**
 * The open world's ground under (x, z) as the prints see it: null on a paved road and its broken
 * edge (the road's ribbon lies over the terrain there, so a print would be hidden under it),
 * else the terrain's surface (`createTerrainSurface`: rock on steep slopes, a puddle where one is
 * drawn, else the dominant ground material's). Pass it as `<Footprints surfaceAt>`; Footprints
 * builds the same from the level's world when given null in the open world.
 */
export function createFootprintSurface(
  world: OpenWorld,
  options: { readonly wetness?: () => number } = {},
): (x: number, z: number) => SurfaceId | null {
  const terrainSurface = createTerrainSurface(world, options);
  const features = createTerrainFeatures(world.terrain.spec);
  /** Per road: how far from its centreline its ribbon reaches, or −1 for unpaved kinds. */
  const reachM = world.layout.roads.map((road) =>
    ROAD_TUNING.looks[road.kind] ? road.widthM / 2 + ROAD_TUNING.ribbon.marginM : -1,
  );
  return (x, z) => {
    world.terrain.features(x, z, features);
    for (let k = 0; k < reachM.length; k++) {
      if ((features.roadDistanceM[k] ?? Number.POSITIVE_INFINITY) <= (reachM[k] ?? -1)) {
        return null;
      }
    }
    return terrainSurface(x, z);
  };
}
