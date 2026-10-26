import { GROUND_MATERIALS } from '@content/schemas/world.schema';
import { ROAD_TUNING } from '@content/tuning/roads';
import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import type { SurfaceId } from '@content/world/surfaces';
import { createTerrainFeatures, createTerrainSample } from '@engine/procgen';
import { mxPerlinNoise3 } from '@engine/procgen/mx-noise';
import type { SurfaceResolver } from './surface-map';
import type { OpenWorld } from './world-level';

/** A foot in more of a puddle than this splashes (the drawn puddle's own 0–1 depth). */
const PUDDLE_UNDERFOOT = 0.5;

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/**
 * The terrain material's puddle at (x, z) (P9.5; `terrain-material.ts`, P7.5): MaterialX noise
 * patches on flat ground, filling as the ground gets wetter. The same maths on the CPU, so a
 * footstep splashes where a puddle is drawn. `normalY`: the ground normal's up component.
 */
export function puddleAt(
  x: number,
  z: number,
  normalY: number,
  wetness: number,
  p: typeof WETNESS_TUNING.terrainPuddles,
): number {
  const wet = smoothstep(p.from, p.to, wetness);
  if (wet <= 0) return 0;
  const flat = smoothstep(p.flat[0], p.flat[1], normalY);
  if (flat <= 0) return 0;
  const noise = mxPerlinNoise3(x / p.scaleM, 0, z / p.scaleM) * 0.5 + 0.5;
  const t = 1 - p.cover;
  return smoothstep(t - p.softness, t + p.softness, noise) * flat * wet;
}

/** Spacing of the central differences that measure the slope, m. */
const SLOPE_STEP_M = 0.5;
/** A query this close to the last one gets the last answer (the player asks every fixed step). */
const REUSE_WITHIN_M = 0.25;

/**
 * What the terrain sounds like underfoot (GDD §7.4): a paved road's surface on its carriageway
 * (P5.1, the road look's), rock past the middle of the rock slope range (where the material is
 * mostly rock), a puddle where the wet ground draws one (P9.5), else the dominant ground
 * material's surface from the layout. Costs about six
 * terrain evaluations, so a query close to the previous one is answered from a one-entry cache.
 */
export function createTerrainSurface(
  world: OpenWorld,
  options: {
    /** The surfaces' wetness now (0–1): past half wet, puddles gather (P9.5). Default: dry. */
    readonly wetness?: () => number;
  } = {},
): SurfaceResolver {
  const wetness = options.wetness ?? (() => 0);
  const puddles = WETNESS_TUNING.terrainPuddles;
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
    if (puddleAt(x, z, 1 / Math.hypot(dx, 1, dz), wetness(), puddles) > PUDDLE_UNDERFOOT) {
      last = 'puddle';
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
