/**
 * Monsoon frogs (P9.4, GDD §12): each frog croaks in bouts. A croak is a train of glottal clicks
 * (18–45 a second) through two resonances (the vocal sac and the throat), so it reads as a croak
 * rather than a buzz; bouts of 3–10 croaks are separated by silences. `density` 0–1 wakes more
 * frogs. Pure and allocation-free per block.
 */
import type { AudioRng } from './noise';
import { createAudioRng, nextUnit } from './noise';

export const FROG_VOICES = 6;

export const FROGS_DSP = {
  pulseHz: [18, 45],
  croakS: [0.12, 0.45],
  /** Between croaks in a bout, and between bouts, s. */
  croakGapS: [0.25, 1.1],
  boutCroaks: [3, 10],
  boutRestS: [3, 12],
  /** The two resonances, Hz, and their pole radius (how sharply they ring). */
  f1Hz: [350, 700],
  f2Hz: [900, 1800],
  poleRadius: 0.993,
  level: 0.12,
} as const;

type Range = readonly [number, number];

export type FrogsState = {
  readonly sampleRate: number;
  readonly rng: AudioRng;
  /** Per frog: its voice (pulse rate, resonator coefficients), level and pan. */
  readonly pulseInc: Float32Array;
  readonly a1: Float32Array;
  readonly a2: Float32Array;
  readonly b1: Float32Array;
  readonly b2: Float32Array;
  readonly level: Float32Array;
  /** Per frog: each resonance's input gain (sin ω: a pole pair rings about 1/sin ω high). */
  readonly ga: Float32Array;
  readonly gb: Float32Array;
  readonly panL: Float32Array;
  readonly panR: Float32Array;
  readonly rank: Float32Array;
  /** Per frog: resonator memory (two each). */
  readonly ya1: Float32Array;
  readonly ya2: Float32Array;
  readonly yb1: Float32Array;
  readonly yb2: Float32Array;
  /** Per frog: pulse phase, time left in the croak (s; ≤ 0 = silent), until the next croak, croaks left in the bout. */
  readonly pulse: Float32Array;
  readonly croakLeft: Float32Array;
  readonly croakLen: Float32Array;
  readonly untilCroak: Float32Array;
  readonly boutLeft: Float32Array;
};

const between = (rng: AudioRng, range: Range): number =>
  range[0] + (range[1] - range[0]) * nextUnit(rng);

export function createFrogsState(seed: number, sampleRate: number): FrogsState {
  const n = FROG_VOICES;
  const f = (): Float32Array => new Float32Array(n);
  const s: FrogsState = {
    sampleRate,
    rng: createAudioRng(seed),
    pulseInc: f(),
    a1: f(),
    a2: f(),
    b1: f(),
    b2: f(),
    level: f(),
    ga: f(),
    gb: f(),
    panL: f(),
    panR: f(),
    rank: f(),
    ya1: f(),
    ya2: f(),
    yb1: f(),
    yb2: f(),
    pulse: f(),
    croakLeft: f(),
    croakLen: f(),
    untilCroak: f(),
    boutLeft: f(),
  };
  const D = FROGS_DSP;
  const r = D.poleRadius;
  for (let v = 0; v < n; v++) {
    s.pulseInc[v] = between(s.rng, D.pulseHz) / sampleRate;
    const w1 = (2 * Math.PI * between(s.rng, D.f1Hz)) / sampleRate;
    const w2 = (2 * Math.PI * between(s.rng, D.f2Hz)) / sampleRate;
    s.a1[v] = 2 * r * Math.cos(w1);
    s.a2[v] = r * r;
    s.b1[v] = 2 * r * Math.cos(w2);
    s.b2[v] = r * r;
    s.ga[v] = Math.sin(w1);
    s.gb[v] = Math.sin(w2);
    s.level[v] = D.level * (0.25 + 0.75 * nextUnit(s.rng) ** 2);
    const pan = nextUnit(s.rng);
    s.panL[v] = Math.cos(pan * Math.PI * 0.5);
    s.panR[v] = Math.sin(pan * Math.PI * 0.5);
    s.rank[v] = (v + nextUnit(s.rng)) / n;
    s.untilCroak[v] = between(s.rng, D.boutRestS) * nextUnit(s.rng);
    s.boutLeft[v] = Math.round(between(s.rng, D.boutCroaks));
  }
  return s;
}

/** Writes `frames` samples (overwriting). `density` 0 (none) … 1 (every frog). */
export function processFrogs(
  s: FrogsState,
  outL: Float32Array,
  outR: Float32Array,
  frames: number,
  density: number,
): void {
  const D = FROGS_DSP;
  const dt = 1 / s.sampleRate;
  const d = Math.min(1, Math.max(0, density));
  outL.fill(0, 0, frames);
  outR.fill(0, 0, frames);
  for (let v = 0; v < FROG_VOICES; v++) {
    const awake = (s.rank[v] ?? 1) < d;
    let ya1 = s.ya1[v] ?? 0;
    let ya2 = s.ya2[v] ?? 0;
    let yb1 = s.yb1[v] ?? 0;
    let yb2 = s.yb2[v] ?? 0;
    let pulse = s.pulse[v] ?? 0;
    let croakLeft = s.croakLeft[v] ?? 0;
    let untilCroak = s.untilCroak[v] ?? 0;
    const a1 = s.a1[v] ?? 0;
    const a2 = s.a2[v] ?? 0;
    const b1 = s.b1[v] ?? 0;
    const b2 = s.b2[v] ?? 0;
    const inc = s.pulseInc[v] ?? 0;
    const g = s.level[v] ?? 0;
    const ga = s.ga[v] ?? 0;
    const gb = s.gb[v] ?? 0;
    const gl = g * (s.panL[v] ?? 0);
    const gr = g * (s.panR[v] ?? 0);
    for (let n = 0; n < frames; n++) {
      let x = 0;
      if (croakLeft > 0) {
        croakLeft -= dt;
        pulse += inc;
        if (pulse >= 1) {
          pulse -= 1;
          // A croak swells and fades across its length.
          const len = s.croakLen[v] ?? 1;
          const at = 1 - croakLeft / len;
          x = Math.sin(Math.PI * Math.min(1, Math.max(0, at)));
        }
      } else {
        untilCroak -= dt;
        if (untilCroak <= 0) {
          const bout = (s.boutLeft[v] ?? 0) - 1;
          if (bout > 0) {
            s.boutLeft[v] = bout;
            untilCroak = between(s.rng, D.croakGapS);
          } else {
            s.boutLeft[v] = Math.round(between(s.rng, D.boutCroaks));
            untilCroak = between(s.rng, D.boutRestS);
          }
          if (awake) {
            const len = between(s.rng, D.croakS);
            s.croakLen[v] = len;
            croakLeft = len;
            pulse = 1;
          }
        }
      }
      const ya = x * ga + a1 * ya1 - a2 * ya2;
      ya2 = ya1;
      ya1 = ya;
      const yb = x * gb + b1 * yb1 - b2 * yb2;
      yb2 = yb1;
      yb1 = yb;
      if (ya1 === 0 && yb1 === 0 && ya2 === 0) continue;
      const y = ya + 0.6 * yb;
      outL[n] = (outL[n] ?? 0) + y * gl;
      outR[n] = (outR[n] ?? 0) + y * gr;
    }
    // Flush denormal-small memory once a croak has rung out.
    if (Math.abs(ya1) + Math.abs(yb1) < 1e-9) {
      ya1 = 0;
      ya2 = 0;
      yb1 = 0;
      yb2 = 0;
    }
    s.ya1[v] = ya1;
    s.ya2[v] = ya2;
    s.yb1[v] = yb1;
    s.yb2[v] = yb2;
    s.pulse[v] = pulse;
    s.croakLeft[v] = croakLeft;
    s.untilCroak[v] = untilCroak;
  }
}
