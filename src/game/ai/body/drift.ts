/**
 * Planted-foot drift (P13.5's foot-sliding check): how far a planted limb's real joint (after IK)
 * moved from where it was when it planted, as the max over a recent window. Pure; allocation-free
 * after creation (a fixed ring of per-plant maxima).
 */

export type DriftTracker = {
  /** Per limb: was it planted last sample, and where it was at the plant. */
  readonly planted: Uint8Array;
  readonly origin: Float64Array;
  /** Per limb: the current plant's max drift so far. */
  readonly current: Float64Array;
  /** Ring of finished (or ongoing) plants: max drift and when it was last updated. */
  readonly ringMax: Float64Array;
  readonly ringAt: Float64Array;
  /** Ring slot of each limb's ongoing plant (−1 when not planted). */
  readonly slot: Int32Array;
  head: number;
};

export function createDriftTracker(limbs: number, capacity = 64): DriftTracker {
  return {
    planted: new Uint8Array(limbs),
    origin: new Float64Array(limbs * 3),
    current: new Float64Array(limbs),
    ringMax: new Float64Array(capacity),
    ringAt: new Float64Array(capacity).fill(Number.NEGATIVE_INFINITY),
    slot: new Int32Array(limbs).fill(-1),
    head: 0,
  };
}

/** Records limb `i`'s joint at (x, y, z) at `nowS`; `planted` says whether it's locked now. */
export function trackDrift(
  d: DriftTracker,
  i: number,
  planted: boolean,
  x: number,
  y: number,
  z: number,
  nowS: number,
): void {
  if (!planted) {
    d.planted[i] = 0;
    d.slot[i] = -1;
    return;
  }
  if (d.planted[i] !== 1) {
    d.planted[i] = 1;
    d.origin[i * 3] = x;
    d.origin[i * 3 + 1] = y;
    d.origin[i * 3 + 2] = z;
    d.current[i] = 0;
    const s = d.head;
    d.head = (d.head + 1) % d.ringMax.length;
    d.slot[i] = s;
    d.ringMax[s] = 0;
    d.ringAt[s] = nowS;
    return;
  }
  const dist = Math.hypot(
    x - (d.origin[i * 3] ?? 0),
    y - (d.origin[i * 3 + 1] ?? 0),
    z - (d.origin[i * 3 + 2] ?? 0),
  );
  if (dist > (d.current[i] ?? 0)) d.current[i] = dist;
  const s = d.slot[i] ?? -1;
  if (s >= 0) {
    d.ringMax[s] = d.current[i] ?? 0;
    d.ringAt[s] = nowS;
  }
}

/** Max drift of any plant updated within the last `windowS`. */
export function maxDrift(d: DriftTracker, nowS: number, windowS: number): number {
  let max = 0;
  for (let s = 0; s < d.ringMax.length; s++) {
    if (nowS - (d.ringAt[s] ?? Number.NEGATIVE_INFINITY) <= windowS) {
      const m = d.ringMax[s] ?? 0;
      if (m > max) max = m;
    }
  }
  return max;
}

/** Forgets everything (a teleport is not a slide). */
export function resetDrift(d: DriftTracker): void {
  d.planted.fill(0);
  d.slot.fill(-1);
  d.ringMax.fill(0);
  d.ringAt.fill(Number.NEGATIVE_INFINITY);
}
