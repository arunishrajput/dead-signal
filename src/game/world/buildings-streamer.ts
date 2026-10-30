import type { BuildingsTuning } from '@content/tuning/buildings';
import { selectLod } from '@engine/procgen';

/**
 * Which POIs are built and how much of each shows (P10.3, ARCHITECTURE §10.4): pure distance
 * logic for `WorldBuildings`. Distances run in plan from the player's feet to the nearest point
 * of a POI's footprint: a circle (its pad) until it is built, its shell's bounds after. Tiers,
 * nearest first: `near` (within `nearM`: interior, props and colliders), `shell` (within the view
 * distance), `hidden`; each switch waits until the distance is `hysteresisM` past its boundary.
 * The interior's fade follows the distance itself (no hysteresis, so it never jumps): solid
 * within `nearM − fadeM`, gone at `nearM`.
 */

export const BUILDING_TIERS = ['near', 'shell', 'hidden'] as const;
export type BuildingTier = (typeof BUILDING_TIERS)[number];

/** A POI in plan: a circle before it's built, its shell's AABB after. */
export type PoiFootprint =
  | {
      readonly kind: 'circle';
      readonly x: number;
      readonly z: number;
      readonly radiusM: number;
    }
  | {
      readonly kind: 'box';
      readonly minX: number;
      readonly minZ: number;
      readonly maxX: number;
      readonly maxZ: number;
    };

/** One POI's streaming state, updated in place every frame. */
export type StreamedPoi = {
  readonly id: string;
  footprint: PoiFootprint;
  /** From the last update's focus to the footprint (0 inside it). */
  distanceM: number;
  tier: BuildingTier;
  /** The interior's opacity, 0 … 1. */
  fade: number;
};

export type StreamerTuning = Pick<
  BuildingsTuning,
  'nearM' | 'fadeM' | 'hysteresisM' | 'buildMarginM'
>;

export function createStreamedPoi(id: string, x: number, z: number, radiusM: number): StreamedPoi {
  return {
    id,
    footprint: { kind: 'circle', x, z, radiusM },
    distanceM: Number.POSITIVE_INFINITY,
    tier: 'hidden',
    fade: 0,
  };
}

/** From now on distances run to the built shell's bounds (world AABB; y is ignored). */
export function setBuiltBounds(
  poi: StreamedPoi,
  bounds: { readonly min: readonly number[]; readonly max: readonly number[] },
): void {
  poi.footprint = {
    kind: 'box',
    minX: bounds.min[0] ?? 0,
    minZ: bounds.min[2] ?? 0,
    maxX: bounds.max[0] ?? 0,
    maxZ: bounds.max[2] ?? 0,
  };
}

/** Plan distance from (x, z) to the footprint's nearest point; 0 inside. */
export function footprintDistance(f: PoiFootprint, x: number, z: number): number {
  if (f.kind === 'circle') return Math.max(0, Math.hypot(x - f.x, z - f.z) - f.radiusM);
  const dx = Math.max(f.minX - x, 0, x - f.maxX);
  const dz = Math.max(f.minZ - z, 0, z - f.maxZ);
  return Math.hypot(dx, dz);
}

const THRESHOLDS: [number, number] = [0, 0];

/** The tier at a distance, keeping `current` until the distance is `hysteresisM` past a boundary. */
export function tierAt(
  distanceM: number,
  current: BuildingTier,
  nearM: number,
  viewM: number,
  hysteresisM: number,
): BuildingTier {
  THRESHOLDS[0] = nearM;
  THRESHOLDS[1] = viewM;
  const level = selectLod(distanceM, THRESHOLDS, BUILDING_TIERS.indexOf(current), hysteresisM);
  return BUILDING_TIERS[level] ?? 'hidden';
}

/** The interior's opacity: 1 within `nearM − fadeM`, falling linearly to 0 at `nearM`. */
export function interiorFade(distanceM: number, nearM: number, fadeM: number): number {
  return Math.min(1, Math.max(0, (nearM - distanceM) / fadeM));
}

/** The view distance of a quality tier: its chunk rings × the chunk size (ARCHITECTURE §10.2). */
export function viewDistanceM(rings: number, chunkSizeM: number): number {
  return rings * chunkSizeM;
}

/** Updates the POI's distance, tier and fade for a focus at (x, z). */
export function updateStreamedPoi(
  poi: StreamedPoi,
  x: number,
  z: number,
  viewM: number,
  tuning: StreamerTuning,
): void {
  poi.distanceM = footprintDistance(poi.footprint, x, z);
  poi.tier = tierAt(poi.distanceM, poi.tier, tuning.nearM, viewM, tuning.hysteresisM);
  poi.fade = interiorFade(poi.distanceM, tuning.nearM, tuning.fadeM);
}

/** Close enough to start building (once started, a POI stays built). */
export function wantsBuild(poi: StreamedPoi, viewM: number, tuning: StreamerTuning): boolean {
  return poi.distanceM <= viewM + tuning.buildMarginM;
}

/** The nearest POI that wants a build and isn't built (or building); null if none. */
export function nextToBuild(
  pois: readonly StreamedPoi[],
  built: (poi: StreamedPoi) => boolean,
  viewM: number,
  tuning: StreamerTuning,
): StreamedPoi | null {
  let best: StreamedPoi | null = null;
  for (const poi of pois) {
    if (built(poi) || !wantsBuild(poi, viewM, tuning)) continue;
    if (!best || poi.distanceM < best.distanceM) best = poi;
  }
  return best;
}

/** True when every POI within `rangeM` passes `ready` (the loading screen's wait). */
export function everyWithin(
  pois: readonly StreamedPoi[],
  rangeM: number,
  ready: (poi: StreamedPoi) => boolean,
): boolean {
  for (const poi of pois) {
    if (poi.distanceM <= rangeM && !ready(poi)) return false;
  }
  return true;
}
