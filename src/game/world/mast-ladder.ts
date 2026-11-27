import type { MAST_TUNING } from '@content/tuning/mast';

type MastTuning = typeof MAST_TUNING;
export type LadderPoint = { x: number; y: number; z: number };

/** The mast's half-width at height `h` (its square section tapers from the foot to the top). */
export function mastHalfAt(t: MastTuning, h: number): number {
  return (t.baseM + (t.topM - t.baseM) * (h / t.heightM)) / 2;
}

/**
 * Where a climber's feet are at height `h` up the ladder (P17.4): on the south face's outside
 * (−z of the foot), `outM` off it, following the taper. Writes `out` (allocation-free).
 */
export function ladderPoint(
  t: MastTuning,
  foot: { readonly x: number; readonly y: number; readonly z: number },
  h: number,
  out: LadderPoint,
): LadderPoint {
  const clamped = Math.min(t.ladder.topM, Math.max(0, h));
  out.x = foot.x;
  out.y = foot.y + clamped;
  out.z = foot.z - mastHalfAt(t, clamped) - t.ladder.outM;
  return out;
}

/** The rungs' heights up the ladder, from the first above the ground to the top. */
export function rungHeights(t: MastTuning): number[] {
  const out: number[] = [];
  for (let h = t.ladder.rungM; h <= t.ladder.topM + 1e-6; h += t.ladder.rungM) out.push(h);
  return out;
}
