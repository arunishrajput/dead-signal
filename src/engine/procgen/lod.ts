/**
 * Level-of-detail selection. `selectLod` is the pure rule (for instanced scatter and chunk rings,
 * which pick levels themselves); `createLod` wraps three's `LOD` for single objects, e.g. a model
 * built with a `LOD0…n` chain (ARCHITECTURE §18).
 */
import type { Object3D } from 'three/webgpu';
import { LOD } from 'three/webgpu';

/**
 * The level for a distance: level i covers [thresholds[i−1], thresholds[i]), the last level
 * everything beyond. Hysteresis keeps the current level until the distance is `hysteresisM`
 * past a boundary, so an object at a threshold doesn't flicker between levels.
 *
 * @param thresholdsM ascending switch distances; `n` thresholds give `n + 1` levels.
 */
export function selectLod(
  distanceM: number,
  thresholdsM: readonly number[],
  current: number,
  hysteresisM: number,
): number {
  let level = Math.min(Math.max(0, Math.floor(current)), thresholdsM.length);
  // Step coarser while past a boundary by the margin, finer while short of one by it.
  while (level < thresholdsM.length && distanceM >= (thresholdsM[level] ?? 0) + hysteresisM)
    level++;
  while (level > 0 && distanceM < (thresholdsM[level - 1] ?? 0) - hysteresisM) level--;
  return level;
}

/**
 * A three `LOD` showing `levels[i]` from `distancesM[i]` (the first is 0). three's hysteresis is
 * a fraction of each switch distance.
 */
export function createLod(
  levels: readonly Object3D[],
  distancesM: readonly number[],
  hysteresis = 0.1,
): LOD {
  if (levels.length !== distancesM.length) throw new Error('createLod: one distance per level');
  const lod = new LOD();
  levels.forEach((level, i) => {
    lod.addLevel(level, distancesM[i] ?? 0, hysteresis);
  });
  return lod;
}
