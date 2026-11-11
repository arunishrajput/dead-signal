/**
 * Two-bone IK (P13.5): where the middle joint (knee, elbow) and the end (ankle, wrist) go so the
 * end reaches a target, the chain's lengths kept and the bend on the pole's side. Pure and
 * allocation-free: the caller passes three.js vectors and gets the joints written into `outMid`
 * and `outEnd`; turning bones to them is the rig's job (`aimBone`).
 */
import type { Vector3 } from 'three/webgpu';

/** Shortest a chain folds to, as a share of |lenA − lenB| beyond it (keeps the solve stable). */
const FOLD_MARGIN = 1e-4;

/**
 * Solves root `a` → target with segment lengths `lenA`, `lenB` and a `pole` *direction* (the side
 * the middle joint bends toward, e.g. forward for a knee). An unreachable target is clamped: the
 * end stops at full reach × `maxReachShare` along the line to it (or folds at the minimum).
 * Returns true when the target itself was reached.
 */
export function solveTwoBone(
  a: Vector3,
  target: Vector3,
  pole: Vector3,
  lenA: number,
  lenB: number,
  maxReachShare: number,
  outMid: Vector3,
  outEnd: Vector3,
): boolean {
  let dx = target.x - a.x;
  let dy = target.y - a.y;
  let dz = target.z - a.z;
  let dist = Math.hypot(dx, dy, dz);
  if (dist < 1e-9) {
    // Target on the root: point the chain at the pole, folded.
    dx = pole.x;
    dy = pole.y;
    dz = pole.z;
    dist = Math.hypot(dx, dy, dz) || 1;
    dx /= dist;
    dy /= dist;
    dz /= dist;
    dist = 0;
  } else {
    dx /= dist;
    dy /= dist;
    dz /= dist;
  }
  const maxReach = (lenA + lenB) * maxReachShare;
  const minReach = Math.abs(lenA - lenB) + FOLD_MARGIN;
  const reach = Math.min(maxReach, Math.max(minReach, dist));
  const reached = dist <= maxReach && dist >= minReach;

  // The pole's component across the line: the bend direction.
  const pd = pole.x * dx + pole.y * dy + pole.z * dz;
  let bx = pole.x - dx * pd;
  let by = pole.y - dy * pd;
  let bz = pole.z - dz * pd;
  let bl = Math.hypot(bx, by, bz);
  if (bl < 1e-6) {
    // Pole along the line: any perpendicular will do (deterministic).
    if (Math.abs(dy) < 0.9) {
      bx = dz;
      by = 0;
      bz = -dx;
    } else {
      bx = 0;
      by = -dz;
      bz = dy;
    }
    bl = Math.hypot(bx, by, bz);
  }
  bx /= bl;
  by /= bl;
  bz /= bl;

  // Law of cosines at the root.
  const cosA = Math.min(
    1,
    Math.max(-1, (lenA * lenA + reach * reach - lenB * lenB) / (2 * lenA * reach)),
  );
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
  outMid.set(
    a.x + (dx * cosA + bx * sinA) * lenA,
    a.y + (dy * cosA + by * sinA) * lenA,
    a.z + (dz * cosA + bz * sinA) * lenA,
  );
  outEnd.set(a.x + dx * reach, a.y + dy * reach, a.z + dz * reach);
  return reached;
}
