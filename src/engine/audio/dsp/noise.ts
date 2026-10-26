/**
 * Noise sources for procedural audio (P9.2 test noise, P9.3 worklets): pure, per-sample, no
 * allocation. Shared by buffer generators on the main thread and by AudioWorklet processors.
 */

/** A fast 32-bit generator (mulberry32): plenty for audio noise, not for anything that matters. */
export type AudioRng = { state: number };

export function createAudioRng(seed: number): AudioRng {
  return { state: seed >>> 0 || 0x9e3779b9 };
}

/** Uniform in [0, 1). */
export function nextUnit(rng: AudioRng): number {
  rng.state = (rng.state + 0x6d2b79f5) >>> 0;
  let t = rng.state;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Uniform in [−1, 1). */
export function nextWhite(rng: AudioRng): number {
  return nextUnit(rng) * 2 - 1;
}

export type NoiseColor = 'white' | 'pink' | 'brown';

/** Filter memory for pink and brown noise. */
export type NoiseState = {
  readonly rng: AudioRng;
  b0: number;
  b1: number;
  b2: number;
  b3: number;
  b4: number;
  b5: number;
  b6: number;
  brown: number;
};

export function createNoiseState(seed: number): NoiseState {
  return {
    rng: createAudioRng(seed),
    b0: 0,
    b1: 0,
    b2: 0,
    b3: 0,
    b4: 0,
    b5: 0,
    b6: 0,
    brown: 0,
  };
}

/**
 * Pink noise (−3 dB/octave): Paul Kellet's "refined" filter bank over white noise, accurate to
 * ±0.05 dB above 9 Hz at 44.1 kHz; scaled to roughly ±1 peaks.
 */
export function nextPink(s: NoiseState): number {
  const w = nextWhite(s.rng);
  s.b0 = 0.99886 * s.b0 + w * 0.0555179;
  s.b1 = 0.99332 * s.b1 + w * 0.0750759;
  s.b2 = 0.969 * s.b2 + w * 0.153852;
  s.b3 = 0.8665 * s.b3 + w * 0.3104856;
  s.b4 = 0.55 * s.b4 + w * 0.5329522;
  s.b5 = -0.7616 * s.b5 - w * 0.016898;
  const pink = s.b0 + s.b1 + s.b2 + s.b3 + s.b4 + s.b5 + s.b6 + w * 0.5362;
  s.b6 = w * 0.115926;
  return pink * 0.11;
}

/** Brown (red) noise (−6 dB/octave): leaky integrated white noise, roughly ±1. */
export function nextBrown(s: NoiseState): number {
  s.brown = (s.brown + 0.02 * nextWhite(s.rng)) / 1.02;
  return s.brown * 3.5;
}

export function nextNoise(s: NoiseState, color: NoiseColor): number {
  switch (color) {
    case 'white':
      return nextWhite(s.rng);
    case 'pink':
      return nextPink(s);
    case 'brown':
      return nextBrown(s);
  }
}

/** Fills `out` with noise of `color` (a buffer's channel). */
export function fillNoise(out: Float32Array, color: NoiseColor, seed: number): void {
  const s = createNoiseState(seed);
  for (let i = 0; i < out.length; i++) out[i] = nextNoise(s, color);
}

/** Crackle: sparse pops of decaying noise (radio static, a creature's interference). */
export type CrackleState = { readonly rng: AudioRng; level: number; decay: number };

export function createCrackleState(seed: number, sampleRate: number, popS = 0.0025): CrackleState {
  return { rng: createAudioRng(seed), level: 0, decay: Math.exp(-1 / (popS * sampleRate)) };
}

/** One sample of crackle at `perSecond` pops (each a burst of noise decaying over ~2.5 ms). */
export function nextCrackle(c: CrackleState, perSecond: number, sampleRate: number): number {
  if (perSecond > 0 && nextUnit(c.rng) < perSecond / sampleRate) {
    const u = nextUnit(c.rng);
    c.level = 0.25 + 0.75 * u * u;
  } else {
    c.level *= c.decay;
  }
  return c.level < 1e-4 ? 0 : c.level * nextWhite(c.rng);
}
