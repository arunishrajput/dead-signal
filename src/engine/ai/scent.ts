/**
 * A target's scent trail (ARCHITECTURE §15; the Pishach track your path from the last 30 s,
 * GDD §8.2): a fixed ring of timestamped positions in typed arrays, so recording and querying
 * never allocate. Points are pushed at a fixed rate in time order; the oldest is overwritten once
 * the ring is full.
 */

/** A trail point written by the queries (reuse one per caller). */
export type ScentPoint = { x: number; y: number; z: number; tS: number };

export type ScentTrail = {
  /**
   * Records a position at sim time `tS` (call at a fixed rate, e.g. 2 Hz). A time earlier than the
   * newest point (a load, a clock reset) starts a new trail.
   */
  push(x: number, y: number, z: number, tS: number): void;
  /** The freshest trail point within `radiusM` of (x, z) younger than `maxAgeS`, written to `out`; false if none. */
  freshestNear(
    x: number,
    z: number,
    radiusM: number,
    nowS: number,
    maxAgeS: number,
    out: ScentPoint,
  ): boolean;
  /** The next point along the trail after the one at `tS` (following it toward the target); false at the head. */
  next(afterTS: number, out: ScentPoint): boolean;
  clear(): void;
  readonly length: number;
};

export function createScentTrail(capacity: number): ScentTrail {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error(`scent trail capacity must be a positive integer, got ${capacity}`);
  }
  const xs = new Float64Array(capacity);
  const ys = new Float64Array(capacity);
  const zs = new Float64Array(capacity);
  const ts = new Float64Array(capacity);
  /** Where the next point is written. */
  let head = 0;
  let count = 0;

  /** Ring index of the `i`-th newest point (0: the newest). */
  const newest = (i: number): number => (head - 1 - i + capacity) % capacity;

  const write = (idx: number, out: ScentPoint): void => {
    out.x = xs[idx] ?? 0;
    out.y = ys[idx] ?? 0;
    out.z = zs[idx] ?? 0;
    out.tS = ts[idx] ?? 0;
  };

  const trail: ScentTrail = {
    push(x, y, z, tS) {
      if (count > 0 && tS < (ts[newest(0)] ?? 0)) trail.clear();
      xs[head] = x;
      ys[head] = y;
      zs[head] = z;
      ts[head] = tS;
      head = (head + 1) % capacity;
      if (count < capacity) count += 1;
    },
    freshestNear(x, z, radiusM, nowS, maxAgeS, out) {
      const r2 = radiusM * radiusM;
      for (let i = 0; i < count; i++) {
        const idx = newest(i);
        const t = ts[idx] ?? 0;
        // Newest first: once one is too old, every later one is too.
        if (nowS - t > maxAgeS) return false;
        const dx = (xs[idx] ?? 0) - x;
        const dz = (zs[idx] ?? 0) - z;
        if (dx * dx + dz * dz <= r2) {
          write(idx, out);
          return true;
        }
      }
      return false;
    },
    next(afterTS, out) {
      // Oldest first: the first point after `afterTS` is the next one toward the head.
      for (let i = count - 1; i >= 0; i--) {
        const idx = newest(i);
        if ((ts[idx] ?? 0) > afterTS) {
          write(idx, out);
          return true;
        }
      }
      return false;
    },
    clear() {
      head = 0;
      count = 0;
    },
    get length() {
      return count;
    },
  };
  return trail;
}
