import { bearing, DEG, wrapAngle } from './ring';

/**
 * Light on a Pishach (GDD §8.2: light-averse), pure geometry. The torch's beam is tested on the
 * horizontal (the player's view as creatures see it has a yaw, no pitch; a Pishach is low and the
 * beam's cone is tall enough at its range), widened by the body's own half-width so a beam on its
 * flank counts.
 */

/**
 * Is (x, z) inside a beam from (ex, ez) facing `yawRad`, a full cone of `coneDeg`, out to
 * `rangeM`, for a body `bodyRadiusM` wide either side?
 */
export function inBeam(
  ex: number,
  ez: number,
  yawRad: number,
  x: number,
  z: number,
  coneDeg: number,
  rangeM: number,
  bodyRadiusM: number,
): boolean {
  const d = Math.hypot(x - ex, z - ez);
  if (d > rangeM) return false;
  if (d < 1e-3) return true;
  const off = Math.abs(wrapAngle(bearing(ex, ez, x, z) - yawRad));
  return off <= coneDeg * 0.5 * DEG + Math.atan2(bodyRadiusM, d);
}

/** How far (radians) (x, z) is off the facing from (ex, ez): 0 dead ahead, π behind. */
export function offView(ex: number, ez: number, yawRad: number, x: number, z: number): number {
  return Math.abs(wrapAngle(bearing(ex, ez, x, z) - yawRad));
}
