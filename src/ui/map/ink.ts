/**
 * Hand-drawn lines for Bhola's map (P11.8): a pen's tremor as smooth noise along the stroke,
 * seeded per stroke so it's the same every time the map opens (computed once, never per frame).
 */

/** A string's 32-bit FNV-1a hash: a stroke's seed from its id. */
export function hashSeed(id: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A lattice value in [−1, 1] for (seed, i): an integer hash, no state. */
function lattice(seed: number, i: number): number {
  let h = Math.imul(seed ^ Math.imul(i, 0x9e3779b1), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  return ((h >>> 0) / 0xffffffff) * 2 - 1;
}

/** Smooth 1D value noise in [−1, 1] at `t` (lattice spacing 1, cosine-eased between). */
export function tremor(seed: number, t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const e = (1 - Math.cos(f * Math.PI)) / 2;
  const a = lattice(seed, i);
  return a + (lattice(seed, i + 1) - a) * e;
}

export type InkStyle = {
  /** Distance between drawn points, sheet units. */
  readonly stepU: number;
  /** Largest sideways wander, sheet units. */
  readonly ampU: number;
  /** The wander's wavelength, sheet units. */
  readonly waveU: number;
};

const r1 = (v: number): string => (Math.round(v * 10) / 10).toString();

/**
 * A polyline (sheet points) as an SVG path drawn by hand: each segment cut every `stepU` and each
 * cut point pushed sideways by the tremor along the whole stroke's length (so the wander runs on
 * smoothly across corners), easing to nothing at both ends so strokes meet where they should.
 */
export function inkPath(
  points: readonly (readonly [number, number])[],
  seed: number,
  style: InkStyle,
): string {
  const first = points[0];
  if (!first) return '';
  let total = 0;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    if (a && b) total += Math.hypot(b[0] - a[0], b[1] - a[1]);
  }
  let d = `M${r1(first[0])} ${r1(first[1])}`;
  let along = 0;
  for (let k = 1; k < points.length; k++) {
    const a = points[k - 1];
    const b = points[k];
    if (!a || !b) continue;
    const dx = b[0] - a[0];
    const dy = b[1] - a[1];
    const len = Math.hypot(dx, dy);
    if (len === 0) continue;
    const nx = -dy / len;
    const ny = dx / len;
    const n = Math.max(1, Math.ceil(len / style.stepU));
    for (let j = 1; j <= n; j++) {
      const t = j / n;
      const s = along + len * t;
      // Pinned at the stroke's ends: eased in over the first and out over the last wavelength.
      const ease = Math.min(1, s / style.waveU, (total - s) / style.waveU);
      const off = tremor(seed, s / style.waveU) * style.ampU * Math.max(0, ease);
      d += ` L${r1(a[0] + dx * t + nx * off)} ${r1(a[1] + dy * t + ny * off)}`;
    }
    along += len;
  }
  return d;
}

/**
 * A pencilled ring round (cx, cy): not quite round, and like a quick hand it starts and ends
 * apart, overrunning its start by `overrunDeg`.
 */
export function pencilRing(
  cx: number,
  cy: number,
  radiusU: number,
  seed: number,
  overrunDeg = 30,
): string {
  const start = (seed % 360) * (Math.PI / 180);
  const sweep = ((360 + overrunDeg) * Math.PI) / 180;
  const steps = 28;
  let d = '';
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const a = start + sweep * t;
    // The radius swells and tightens a little round the ring and drifts inward as the hand closes.
    const r = radiusU * (1 + 0.1 * tremor(seed, t * 3) - 0.08 * t);
    d += `${i === 0 ? 'M' : ' L'}${r1(cx + Math.cos(a) * r)} ${r1(cy + Math.sin(a) * r)}`;
  }
  return d;
}
