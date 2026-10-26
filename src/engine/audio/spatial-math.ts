/**
 * Pure maths for spatial audio (P9.2): Web Audio's distance gain (to rank voices by how loud they
 * reach the listener) and the occlusion filter. No Web Audio here; `spatial.ts` applies it.
 */

export type DistanceModel = 'linear' | 'inverse' | 'exponential';

/** How a source fades with distance (a `PannerNode`'s distance parameters). */
export type DistanceSettings = {
  readonly model: DistanceModel;
  /** Full level up to here, m. */
  readonly refM: number;
  /** Linear: silent from here. Every model: the source isn't worth a voice beyond it. */
  readonly maxM: number;
  readonly rolloff: number;
};

const clamp = (x: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, x));

/** A `PannerNode`'s distance gain at `distanceM` (the Web Audio spec's formulas). */
export function distanceGain(s: DistanceSettings, distanceM: number): number {
  switch (s.model) {
    case 'linear': {
      const d = clamp(distanceM, s.refM, s.maxM);
      const span = s.maxM - s.refM;
      return span > 0 ? 1 - (clamp(s.rolloff, 0, 1) * (d - s.refM)) / span : 1;
    }
    case 'inverse': {
      const d = Math.max(distanceM, s.refM);
      return s.refM / (s.refM + s.rolloff * (d - s.refM));
    }
    case 'exponential': {
      const d = Math.max(distanceM, s.refM);
      return (d / s.refM) ** -s.rolloff;
    }
  }
}

export type OcclusionTuning = {
  /** The lowpass cutoff with a clear line, Hz (above hearing: no colouring). */
  readonly openHz: number;
  /** Fully blocked, Hz: a wall lets the low end through. */
  readonly closedHz: number;
  /** Fully blocked, the level that still gets through (linear). */
  readonly closedGain: number;
};

/**
 * The filter for an occlusion of 0 (clear) … 1 (every ray blocked): the cutoff moves
 * geometrically (an even sweep to the ear), the gain linearly.
 */
export function occlusionFilter(
  occlusion: number,
  t: OcclusionTuning,
): { readonly cutoffHz: number; readonly gain: number } {
  const o = clamp(occlusion, 0, 1);
  return {
    cutoffHz: t.openHz * (t.closedHz / t.openHz) ** o,
    gain: 1 + (t.closedGain - 1) * o,
  };
}

/** Eases `current` toward `target` with time constant `tauS` (frame-rate independent). */
export function approach(current: number, target: number, tauS: number, dtS: number): number {
  return tauS <= 0 ? target : current + (target - current) * (1 - Math.exp(-dtS / tauS));
}

/**
 * The end of occlusion ray `index` of `count` (P9.2): ray 0 aims at the source itself, the others
 * at points `spreadM` to either side of it, across the line from the listener (horizontal), so a
 * source just round a corner is partly heard. Writes into `out` (no allocation).
 */
export function occlusionRayTarget(
  listener: { readonly x: number; readonly z: number },
  source: { readonly x: number; readonly y: number; readonly z: number },
  index: number,
  count: number,
  spreadM: number,
  out: { x: number; y: number; z: number },
): void {
  out.x = source.x;
  out.y = source.y;
  out.z = source.z;
  if (index === 0 || count < 2) return;
  const dx = source.x - listener.x;
  const dz = source.z - listener.z;
  const len = Math.hypot(dx, dz);
  if (len < 1e-6) return;
  // Alternate sides, spreading further for later rays: +1, −1, +2, −2, …
  const side = index % 2 === 1 ? 1 : -1;
  const step = Math.ceil(index / 2);
  const offset = side * step * spreadM;
  out.x += (-dz / len) * offset;
  out.z += (dx / len) * offset;
}
