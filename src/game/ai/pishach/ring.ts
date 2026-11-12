/**
 * The pack's ring round the player (GDD §8.2, P14.4): pure geometry for the coordinator
 * (`pack.ts`). Bearings use the yaw convention (`engine/ai/steering.ts`): bearing 0 points −z, a
 * point at bearing b and distance r from (cx, cz) is (cx − r sin b, cz − r cos b), and a positive
 * bearing turns left. Allocation-free: callers pass the buffers.
 */

const TAU = Math.PI * 2;
export const DEG = Math.PI / 180;

/** The angle wrapped into (−π, π]. */
export function wrapAngle(a: number): number {
  let d = a % TAU;
  if (d <= -Math.PI) d += TAU;
  else if (d > Math.PI) d -= TAU;
  return d;
}

/** The bearing from (ax, az) to (bx, bz) (0 when they coincide). */
export function bearing(ax: number, az: number, bx: number, bz: number): number {
  const dx = bx - ax;
  const dz = bz - az;
  if (dx === 0 && dz === 0) return 0;
  return Math.atan2(-dx, -dz);
}

export type RingRadiusTuning = {
  readonly startM: number;
  readonly minM: number;
  readonly tightenS: number;
};

/** The ring's radius after it has held `heldS` seconds: `startM` easing linearly to `minM`. */
export function ringRadius(t: RingRadiusTuning, heldS: number): number {
  if (t.tightenS <= 0) return t.minM;
  const k = Math.min(1, Math.max(0, heldS / t.tightenS));
  return t.startM + (t.minM - t.startM) * k;
}

/** Slot offsets in radians for a ring of `n` (1…), from `slotsDeg` (index n − 1); clamped to the table. */
export function slotOffsetsRad(slotsDeg: readonly (readonly number[])[]): readonly Float64Array[] {
  return slotsDeg.map((row) => Float64Array.from(row, (d) => d * DEG));
}

/** Turns `from` toward `to` by at most `maxStep` radians. */
export function turnToward(from: number, to: number, maxStep: number): number {
  const d = wrapAngle(to - from);
  if (Math.abs(d) <= maxStep) return wrapAngle(to);
  return wrapAngle(from + Math.sign(d) * maxStep);
}

/** Most members a ring assigns at once (a pack is 3–5; spare room for strays). */
export const MAX_RING = 8;

/** Scratch for {@link assignSlots}: index buffers, reused. */
export type AssignScratch = {
  readonly memberOrder: Int32Array;
  readonly slotOrder: Int32Array;
  readonly memberKey: Float64Array;
  readonly slotKey: Float64Array;
};

export function createAssignScratch(): AssignScratch {
  return {
    memberOrder: new Int32Array(MAX_RING),
    slotOrder: new Int32Array(MAX_RING),
    memberKey: new Float64Array(MAX_RING),
    slotKey: new Float64Array(MAX_RING),
  };
}

/** Sorts `order[0..n)` (indices into `keys`) by key, ascending (insertion sort: n ≤ 8). */
function sortBy(order: Int32Array, n: number, keys: Float64Array): void {
  for (let i = 0; i < n; i++) order[i] = i;
  for (let i = 1; i < n; i++) {
    const v = order[i] as number;
    const k = keys[v] as number;
    let j = i - 1;
    while (j >= 0 && (keys[order[j] as number] as number) > k) {
      order[j + 1] = order[j] as number;
      j--;
    }
    order[j + 1] = v;
  }
}

/**
 * Assigns `m` members to `m` slots by bearing (GDD §8.2: each takes the side it's on). `rel[i]` is
 * member i's bearing from the ring's centre relative to the ring's front (radians, any wrap);
 * `slotIdx[k]` the slot indices on offer and `offsets[slot]` each slot's bearing from the front.
 * The members keep their order round the circle (no two cross paths): of the m rotations of that
 * order onto the slots (sorted by bearing), the one turning them least in total wins. `current`
 * holds each member's slot now (−1: none); it is kept unless it isn't a valid assignment or the
 * best saves more than `hysteresisRad` of turning. Writes `out[i]`; returns true if it changed.
 */
export function assignSlots(
  rel: ArrayLike<number>,
  m: number,
  offsets: ArrayLike<number>,
  slotIdx: ArrayLike<number>,
  current: ArrayLike<number>,
  out: Int32Array,
  hysteresisRad: number,
  scratch: AssignScratch,
): boolean {
  if (m <= 0) return false;
  if (m > MAX_RING) throw new Error(`[pishach] a ring of ${m} exceeds ${MAX_RING}`);
  const mo = scratch.memberOrder;
  const so = scratch.slotOrder;
  for (let i = 0; i < m; i++) {
    scratch.memberKey[i] = wrapAngle(rel[i] as number);
    scratch.slotKey[i] = wrapAngle(offsets[slotIdx[i] as number] as number);
  }
  sortBy(mo, m, scratch.memberKey);
  sortBy(so, m, scratch.slotKey);
  let best = Number.POSITIVE_INFINITY;
  let bestRot = 0;
  for (let r = 0; r < m; r++) {
    let cost = 0;
    for (let k = 0; k < m; k++) {
      const member = mo[k] as number;
      const slot = slotIdx[so[(k + r) % m] as number] as number;
      cost += Math.abs(wrapAngle((rel[member] as number) - (offsets[slot] as number)));
    }
    if (cost < best - 1e-9) {
      best = cost;
      bestRot = r;
    }
  }
  // The current assignment: valid when every member holds a distinct offered slot.
  let valid = true;
  let currentCost = 0;
  for (let i = 0; i < m && valid; i++) {
    const s = current[i] as number;
    let offered = false;
    for (let k = 0; k < m; k++) if (slotIdx[k] === s) offered = true;
    for (let j = 0; j < i; j++) if (current[j] === s) offered = false;
    if (!offered) valid = false;
    else currentCost += Math.abs(wrapAngle((rel[i] as number) - (offsets[s] as number)));
  }
  if (valid && currentCost <= best + hysteresisRad) {
    let changed = false;
    for (let i = 0; i < m; i++) {
      if (out[i] !== current[i]) changed = true;
      out[i] = current[i] as number;
    }
    return changed;
  }
  let changed = false;
  for (let k = 0; k < m; k++) {
    const member = mo[k] as number;
    const slot = slotIdx[so[(k + bestRot) % m] as number] as number;
    if (current[member] !== slot) changed = true;
    out[member] = slot;
  }
  return changed;
}

/**
 * The coverage of a set of bearings round a point: 360° less the widest empty gap between
 * neighbours (radians; 0 for one bearing). The e2e's "different sides of the player".
 */
export function bearingSpread(bearings: readonly number[]): number {
  if (bearings.length < 2) return 0;
  const sorted = bearings.map(wrapAngle).sort((a, b) => a - b);
  let widest = 0;
  for (let i = 0; i < sorted.length; i++) {
    const a = sorted[i] as number;
    const b = i + 1 < sorted.length ? (sorted[i + 1] as number) : (sorted[0] as number) + TAU;
    widest = Math.max(widest, b - a);
  }
  return TAU - widest;
}
