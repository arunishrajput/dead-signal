/**
 * Music renders (P9.8): a music box playing a melody (Sharda's lullaby, GDD §12), and two
 * stingers (a rising dread that breaks into a low boom; a sudden hit). Rendered once in the synth
 * worker; normalized to `PEAK` like the calls. Pure.
 */
import type { AudioRng } from './noise';
import { createNoiseState, nextUnit, nextWhite } from './noise';

const PEAK = 0.8;

function normalize(out: Float32Array): Float32Array {
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) * PEAK) / peak;
  return out;
}

/** A note: semitones from the tonic, and its length in beats. */
export type Note = readonly [semitones: number, beats: number];

/**
 * Sharda's lullaby (original; GDD §12, the main theme): eight bars in a gentle pentatonic
 * (Sa Re Ma Pa Dha: Raag Durga's notes), rocking like a cradle, ending on the tonic.
 */
export const LULLABY: readonly Note[] = [
  [7, 1],
  [9, 0.5],
  [7, 0.5],
  [5, 1],
  [2, 1],
  [5, 1],
  [2, 0.5],
  [0, 0.5],
  [2, 2],
  [0, 1],
  [2, 0.5],
  [5, 0.5],
  [7, 1],
  [9, 1],
  [7, 1.5],
  [5, 0.5],
  [2, 2],
  [9, 1],
  [12, 0.5],
  [9, 0.5],
  [7, 1],
  [5, 1],
  [7, 1],
  [5, 0.5],
  [2, 0.5],
  [5, 2],
  [2, 1],
  [5, 0.5],
  [2, 0.5],
  [0, 1],
  [-3, 1],
  [0, 4],
];

/** A music box tine's partials (ratios to the fundamental), their levels and decay times, s. */
const TINE = [
  [1, 1, 1.6],
  [2.76, 0.32, 0.6],
  [5.4, 0.14, 0.25],
  [8.93, 0.06, 0.12],
] as const;

/**
 * The melody on a music box: each note a struck tine (inharmonic partials decaying at their own
 * rates, a tick at the strike), a worn mechanism (each note a few cents off, the tempo wavering).
 */
export function renderMusicBox(
  rng: AudioRng,
  sr: number,
  melody: readonly Note[] = LULLABY,
  options: { readonly tonicHz?: number; readonly bpm?: number } = {},
): Float32Array {
  const tonic = options.tonicHz ?? 523.25; // C5: a music box's register
  const beatS = 60 / (options.bpm ?? 76);
  let total = 0;
  for (const [, beats] of melody) total += beats;
  const out = new Float32Array(Math.ceil((total * beatS + 2) * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  let at = 0;
  for (const [semi, beats] of melody) {
    const cents = (nextUnit(rng) - 0.5) * 18;
    const hz = tonic * 2 ** ((semi + cents / 100) / 12);
    const start = Math.floor(at * sr);
    const level = 0.75 + 0.25 * nextUnit(rng);
    const length = Math.min(out.length - start, Math.ceil(2.2 * sr));
    for (let k = 0; k < length; k++) {
      const t = k / sr;
      let y = 0;
      for (const [ratio, gain, decayS] of TINE) {
        if (hz * ratio > sr * 0.45) continue;
        y += gain * Math.exp(-t / decayS) * Math.sin(2 * Math.PI * hz * ratio * t);
      }
      // The strike's tick.
      if (t < 0.004) y += 0.3 * (1 - t / 0.004) * nextWhite(noise.rng);
      out[start + k] = (out[start + k] ?? 0) + level * y;
    }
    // The mechanism wavers: ±3 % per note.
    at += beats * beatS * (0.97 + 0.06 * nextUnit(rng));
  }
  return normalize(out);
}

/**
 * A rising stinger: a cluster of detuned sawtooth voices (a minor second and a tritone) swelling
 * through an opening lowpass with a noise riser, then cut by a low boom that rings out.
 */
export function renderStingerRise(rng: AudioRng, sr: number): Float32Array {
  const riseS = 2.2;
  const out = new Float32Array(Math.ceil((riseS + 3) * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const roots = [110, 116.5, 155.6, 220, 233.1, 311.1];
  const phases = roots.map(() => nextUnit(rng));
  const detune = roots.map(() => 1 + (nextUnit(rng) - 0.5) * 0.01);
  let lp1 = 0;
  let lp2 = 0;
  let noiseLp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let y = 0;
    if (t < riseS) {
      const u = t / riseS;
      let saw = 0;
      for (let v = 0; v < roots.length; v++) {
        const p = ((phases[v] ?? 0) + (roots[v] ?? 110) * (detune[v] ?? 1) * t) % 1;
        saw += 2 * p - 1;
      }
      const cut = 200 * 20 ** u;
      const a = 1 - Math.exp((-2 * Math.PI * cut) / sr);
      lp1 += a * (saw / roots.length - lp1);
      lp2 += a * (lp1 - lp2);
      noiseLp += 0.2 * (nextWhite(noise.rng) - noiseLp);
      y = (lp2 * 0.9 + noiseLp * 0.35) * u ** 2;
    } else {
      // The boom: a falling sine and a dark tail.
      const k = t - riseS;
      const hz = 38 + 30 * Math.exp(-k / 0.08);
      y = Math.exp(-k / 0.9) * Math.sin(2 * Math.PI * hz * k) * 1.4;
      noiseLp += 0.02 * (nextWhite(noise.rng) - noiseLp);
      y += Math.exp(-k / 0.5) * noiseLp * 2;
    }
    out[i] = y;
  }
  return normalize(out);
}

/** A hit: a bright burst, a sub thump and a screech of high, detuned strings that fades. */
export function renderStingerHit(rng: AudioRng, sr: number): Float32Array {
  const out = new Float32Array(Math.ceil(2.4 * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const screech = [1870, 1985, 2640, 2795].map((hz) => hz * (1 + (nextUnit(rng) - 0.5) * 0.02));
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let y = 1.2 * Math.exp(-t / 0.04) * nextWhite(noise.rng);
    const hz = 34 + 40 * Math.exp(-t / 0.05);
    y += 1.5 * Math.exp(-t / 0.35) * Math.sin(2 * Math.PI * hz * t);
    let s = 0;
    for (const f of screech) s += Math.sin(2 * Math.PI * f * t + 3 * Math.sin(2 * Math.PI * 6 * t));
    y += 0.25 * Math.exp(-t / 0.7) * (1 - Math.exp(-t / 0.02)) * s;
    out[i] = y;
  }
  return normalize(out);
}
