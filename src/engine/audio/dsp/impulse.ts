/**
 * Generated impulse responses for the convolution reverb (P9.6): a diffuse tail of decorrelated
 * noise per channel decaying at the space's RT60, darkening as it decays (air and soft surfaces
 * eat the highs first), after a predelay; plus discrete reflections (a room's nearby walls, a
 * valley's echoes off the hills, a stepwell's flutter), each a short smear of noise, panned.
 * Pure: the same spec and seed render the same response.
 */
import { createAudioRng, nextWhite } from './noise';

export type Reflection = {
  readonly delayS: number;
  /** Linear, relative to the tail's start. */
  readonly gain: number;
  /** −1 left … 1 right. */
  readonly pan: number;
};

export type ImpulseSpec = {
  /** Rendered length, s. */
  readonly lengthS: number;
  /** RT60: the tail falls 60 dB over this, s. */
  readonly decayS: number;
  /** Silence before the first sound, s (the distance to the nearest surfaces). */
  readonly predelayS: number;
  /** The tail's lowpass: from `brightHz` at the start to `darkHz` by the end. */
  readonly brightHz: number;
  readonly darkHz: number;
  /** The diffuse tail's level (0 = reflections only). */
  readonly tail: number;
  readonly reflections: readonly Reflection[];
  /** Each reflection is smeared over this long (diffusion), s. */
  readonly smearS: number;
};

/** Writes a stereo impulse response for `spec`. */
export function renderImpulse(
  spec: ImpulseSpec,
  sampleRate: number,
  seed: number,
): { readonly left: Float32Array; readonly right: Float32Array } {
  const n = Math.max(1, Math.ceil(spec.lengthS * sampleRate));
  const left = new Float32Array(n);
  const right = new Float32Array(n);
  const rngL = createAudioRng(seed);
  const rngR = createAudioRng(seed ^ 0x5f3759df);
  const rng = createAudioRng(seed ^ 0x1234567);
  // −60 dB over decayS: amplitude e^(−t/τ) with τ = decayS / ln(1000).
  const tau = spec.decayS / Math.log(1000);
  const pre = Math.floor(spec.predelayS * sampleRate);
  const attack = 0.004 * sampleRate;

  // The tail.
  if (spec.tail > 0) {
    let lpL = 0;
    let lpR = 0;
    for (let i = pre; i < n; i++) {
      const t = (i - pre) / sampleRate;
      const env = spec.tail * Math.exp(-t / tau) * Math.min(1, (i - pre) / attack);
      const hz = spec.brightHz * (spec.darkHz / spec.brightHz) ** (i / n);
      const a = 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
      lpL += a * (nextWhite(rngL) - lpL);
      lpR += a * (nextWhite(rngR) - lpR);
      left[i] = env * lpL;
      right[i] = env * lpR;
    }
  }

  // The reflections, on top.
  const smear = Math.max(1, Math.floor(spec.smearS * sampleRate));
  for (const r of spec.reflections) {
    const start = pre + Math.floor(r.delayS * sampleRate);
    const gl = Math.cos(((r.pan + 1) * Math.PI) / 4);
    const gr = Math.sin(((r.pan + 1) * Math.PI) / 4);
    // Later reflections are also darker: the same lowpass curve as the tail at their time.
    const hz = spec.brightHz * (spec.darkHz / spec.brightHz) ** Math.min(1, start / n);
    const a = 1 - Math.exp((-2 * Math.PI * hz) / sampleRate);
    let lp = 0;
    for (let k = 0; k < smear * 4 && start + k < n; k++) {
      lp += a * (nextWhite(rng) - lp);
      const env = r.gain * Math.exp(-k / smear);
      left[start + k] = (left[start + k] ?? 0) + env * lp * gl;
      right[start + k] = (right[start + k] ?? 0) + env * lp * gr;
    }
  }
  return { left, right };
}
