import type { FootprintsTuning } from '@content/tuning/footprints';

/** Which foot made a print: 0 her left, 1 her right (the right is drawn mirrored). */
export type FootSide = 0 | 1;
export const LEFT_FOOT: FootSide = 0;
export const RIGHT_FOOT: FootSide = 1;

export type FootprintFade = FootprintsTuning['fade'];

/** A print's whole life, s: fade in, hold, fade out. */
export function footprintLifeS(fade: FootprintFade): number {
  return fade.inS + fade.holdS + fade.outS;
}

/**
 * A print's opacity (0–1) at `ageS` seconds old: a linear fade in over `inS`, full for `holdS`,
 * a linear fade out over `outS`, then 0. The footprint material computes the same on the GPU.
 */
export function footprintFade(ageS: number, fade: FootprintFade): number {
  if (ageS < 0) return 0;
  const fadeIn = fade.inS > 0 ? Math.min(1, ageS / fade.inS) : 1;
  const out = fade.outS > 0 ? (ageS - fade.inS - fade.holdS) / fade.outS : 0;
  return fadeIn * (1 - Math.min(1, Math.max(0, out)));
}

/** One print as read from the trail (the caller's scratch: `read` fills it in place). */
export type FootprintView = {
  /** Where it lies on the ground (its centre), and the ground's normal there. */
  x: number;
  y: number;
  z: number;
  nx: number;
  ny: number;
  nz: number;
  /** Where its toes point (the player pose's yaw convention: 0 faces −z, positive turns left). */
  yawRad: number;
  foot: FootSide;
  /** When it was laid (the trail's clock, sim seconds). */
  atS: number;
  /** 0–1: how deep and dark (the surface and its wetness). */
  strength: number;
  /** 0–1, a stable per-print random (the edge's breakup). */
  seed: number;
};

export function createFootprintView(): FootprintView {
  return {
    x: 0,
    y: 0,
    z: 0,
    nx: 0,
    ny: 1,
    nz: 0,
    yawRad: 0,
    foot: 0,
    atS: 0,
    strength: 0,
    seed: 0,
  };
}

/**
 * The prints that exist (ARCHITECTURE §15, P13.8): a preallocated ring of at most `cap` prints in
 * the order they were laid. Adding past the cap overwrites the oldest; `expire` drops prints past
 * their life (oldest first: they are laid in time order). Allocation-free except `setCap`.
 */
export type FootprintTrail = {
  /** The most `cap` can ever be (the storage). */
  readonly capacity: number;
  /** The most prints that exist at once now (the quality tier's). */
  readonly cap: number;
  /** Prints in the trail (the live ones once `expire` has run this frame). */
  readonly count: number;
  /** Prints ever added, overwritten ones included. */
  readonly added: number;
  /** Bumps on every change (add, expire, clear, cap): the renderer rewrites its instances then. */
  readonly version: number;
  add(
    x: number,
    y: number,
    z: number,
    yawRad: number,
    nx: number,
    ny: number,
    nz: number,
    foot: FootSide,
    atS: number,
    strength?: number,
  ): void;
  /** Drops the prints whose life has ended by `nowS`; returns how many went. */
  expire(nowS: number): number;
  /** The `i`-th print, oldest first (0 ≤ i < count), into `out`. */
  read(i: number, out: FootprintView): FootprintView;
  /** The `i`-th print's opacity at `nowS`. */
  fadeAt(i: number, nowS: number): number;
  /** A new cap (1 … capacity): keeps the newest prints that fit. */
  setCap(cap: number): void;
  clear(): void;
};

/** Floats per print: x, y, z, yaw, nx, ny, nz, foot, atS, strength, seed. */
const STRIDE = 11;
/** The golden ratio's fraction: successive seeds spread evenly over [0, 1). */
const GOLDEN = 0.618_033_988_749_895;

export function createFootprintTrail(
  capacity: number,
  fade: FootprintFade,
  cap: number = capacity,
): FootprintTrail {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error(`[footprints] bad trail capacity: ${capacity}`);
  }
  const data = new Float64Array(capacity * STRIDE);
  const lifeS = footprintLifeS(fade);
  let limit = clampCap(cap, capacity);
  /** Slot of the oldest print; the ring wraps at `limit`. */
  let start = 0;
  let size = 0;
  let added = 0;
  let version = 0;

  const slot = (i: number): number => ((start + i) % limit) * STRIDE;

  const trail: FootprintTrail = {
    capacity,
    get cap() {
      return limit;
    },
    get count() {
      return size;
    },
    get added() {
      return added;
    },
    get version() {
      return version;
    },
    add(x, y, z, yawRad, nx, ny, nz, foot, atS, strength = 1) {
      let o: number;
      if (size < limit) {
        o = slot(size);
        size += 1;
      } else {
        o = start * STRIDE;
        start = (start + 1) % limit;
      }
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = z;
      data[o + 3] = yawRad;
      data[o + 4] = nx;
      data[o + 5] = ny;
      data[o + 6] = nz;
      data[o + 7] = foot;
      data[o + 8] = atS;
      data[o + 9] = strength;
      data[o + 10] = (added * GOLDEN) % 1;
      added += 1;
      version += 1;
    },
    expire(nowS) {
      let dropped = 0;
      while (size > 0 && nowS - (data[start * STRIDE + 8] ?? 0) >= lifeS) {
        start = (start + 1) % limit;
        size -= 1;
        dropped += 1;
      }
      if (size === 0) start = 0;
      if (dropped > 0) version += 1;
      return dropped;
    },
    read(i, out) {
      const o = slot(i);
      out.x = data[o] ?? 0;
      out.y = data[o + 1] ?? 0;
      out.z = data[o + 2] ?? 0;
      out.yawRad = data[o + 3] ?? 0;
      out.nx = data[o + 4] ?? 0;
      out.ny = data[o + 5] ?? 1;
      out.nz = data[o + 6] ?? 0;
      out.foot = data[o + 7] === 1 ? 1 : 0;
      out.atS = data[o + 8] ?? 0;
      out.strength = data[o + 9] ?? 0;
      out.seed = data[o + 10] ?? 0;
      return out;
    },
    fadeAt(i, nowS) {
      return footprintFade(nowS - (data[slot(i) + 8] ?? 0), fade);
    },
    setCap(next) {
      const capped = clampCap(next, capacity);
      if (capped === limit) return;
      // Rare (a tier change): lay the newest that fit out from slot 0.
      const keep = Math.min(size, capped);
      const copy = new Float64Array(keep * STRIDE);
      for (let k = 0; k < keep; k++) {
        copy.set(data.subarray(slot(size - keep + k), slot(size - keep + k) + STRIDE), k * STRIDE);
      }
      data.set(copy);
      limit = capped;
      start = 0;
      size = keep;
      version += 1;
    },
    clear() {
      start = 0;
      size = 0;
      version += 1;
    },
  };
  return trail;
}

function clampCap(cap: number, capacity: number): number {
  return Math.max(1, Math.min(capacity, Math.floor(cap)));
}
