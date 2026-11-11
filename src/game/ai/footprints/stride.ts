import type { FootprintsTuning } from '@content/tuning/footprints';
import type { FootSide } from './trail';
import { LEFT_FOOT } from './trail';

/**
 * Her gait as prints (GDD §8.1 "Tell"). Yaw follows the player pose's convention (three's
 * `rotation.y`): yaw 0 faces −z, positive turns left, forward = (−sin yaw, −cos yaw) and left =
 * (−cos yaw, sin yaw).
 */

/** Distance between successive prints (one foot, then the other) at `speedMps`. */
export function stepLength(speedMps: number, step: FootprintsTuning['step']): number {
  const m = step.baseM + step.perMps * Math.max(0, speedMps);
  return Math.min(step.maxM, Math.max(step.minM, m));
}

/** The yaw that faces along (dx, dz) (any length but zero). */
export function yawAlong(dx: number, dz: number): number {
  return Math.atan2(-dx, -dz);
}

/** `a` wrapped into (−π, π]. */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t <= 0 ? t + 2 * Math.PI : t) - Math.PI;
}

export type FootPlacement = { x: number; z: number; yawRad: number };

/**
 * Where a foot lands when she is at (x, z) travelling along `travelYawRad`: her left foot
 * `lateralM` to the left of her line, her right foot to the right, and the print's toes pointing
 * **back** along the way she came (yaw = travel + π: her feet are turned backward, so the trail
 * reads as if she walked the other way). Writes `out` and returns it.
 */
export function placeFoot(
  x: number,
  z: number,
  travelYawRad: number,
  foot: FootSide,
  lateralM: number,
  out: FootPlacement,
): FootPlacement {
  const side = foot === LEFT_FOOT ? lateralM : -lateralM;
  out.x = x - Math.cos(travelYawRad) * side;
  out.z = z + Math.sin(travelYawRad) * side;
  out.yawRad = wrapAngle(travelYawRad + Math.PI);
  return out;
}
