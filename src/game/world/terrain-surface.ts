import { GROUND_MATERIALS } from '@content/schemas/world.schema';
import { ROAD_TUNING } from '@content/tuning/roads';
import { TERRAIN_TUNING } from '@content/tuning/terrain';
import type { SurfaceId } from '@content/world/surfaces';
import { createTerrainFeatures, createTerrainSample } from '@engine/procgen';
import type { SurfaceResolver } from './surface-map';
import type { OpenWorld } from './world-level';

/** Spacing of the central differences that measure the slope, m. */
const SLOPE_STEP_M = 0.5;
/** A query this close to the last one gets the last answer (the player asks every fixed step). */
const REUSE_WITHIN_M = 0.25;

/**
 * What the terrain sounds like underfoot (GDD §7.4): a paved road's surface on its carriageway
 * (P5.1, the road look's), rock past the middle of the rock slope range (where the material is
 * mostly rock), else the dominant ground material's surface from the layout. Costs about six
 * terrain evaluations, so a query close to the previous one is answered from a one-entry cache.
 */
export function createTerrainSurface(world: OpenWorld): SurfaceResolver {
  const { terrain } = world;
  const { ground, rock } = world.layout.surfaces;
  const rockFrom = (TERRAIN_TUNING.rockSlope.from + TERRAIN_TUNING.rockSlope.full) / 2;
  const sample = createTerrainSample();
  const features = createTerrainFeatures(terrain.spec);
  /** Per road: half its paved width and its surface, or null for unpaved kinds. */
  const paved = world.layout.roads.map((road) => {
    const look = ROAD_TUNING.looks[road.kind];
    return look ? { halfWidthM: road.widthM / 2, surface: look.surface } : null;
  });
  let lastX = Number.NaN;
  let lastZ = Number.NaN;
  let last: SurfaceId = rock;
  return (x, z) => {
    if (Math.abs(x - lastX) < REUSE_WITHIN_M && Math.abs(z - lastZ) < REUSE_WITHIN_M) return last;
    lastX = x;
    lastZ = z;
    terrain.features(x, z, features);
    for (let k = 0; k < paved.length; k++) {
      const road = paved[k];
      if (road && (features.roadDistanceM[k] ?? Number.POSITIVE_INFINITY) <= road.halfWidthM) {
        last = road.surface;
        return last;
      }
    }
    const s = SLOPE_STEP_M;
    const dx = (terrain.height(x + s, z) - terrain.height(x - s, z)) / (2 * s);
    const dz = (terrain.height(x, z + s) - terrain.height(x, z - s)) / (2 * s);
    if (1 - 1 / Math.hypot(dx, 1, dz) > rockFrom) {
      last = rock;
      return last;
    }
    terrain.sample(x, z, sample);
    let best = 0;
    for (let c = 1; c < GROUND_MATERIALS.length; c++) {
      if ((sample.ground[c] ?? 0) > (sample.ground[best] ?? 0)) best = c;
    }
    const material = GROUND_MATERIALS[best];
    last = material ? ground[material] : rock;
    return last;
  };
}
