/**
 * Seeded coherent noise for terrain, scatter and textures (CPU side; the GPU side is TSL's
 * MaterialX noise in `engine/render/tsl/`). Simplex comes from `simplex-noise`, seeded by our RNG;
 * fbm, ridged and domain warp are built on any 2D/3D noise. Outputs are documented per function.
 * The hot paths allocate nothing: options are read, never copied, and warps write into `out`.
 */
import { createNoise2D, createNoise3D } from 'simplex-noise';
import { createRng } from './rng';

/** Simplex noise in [-1, 1]. */
export type Noise2 = (x: number, y: number) => number;
export type Noise3 = (x: number, y: number, z: number) => number;

export function createSimplex2(...seed: readonly (string | number)[]): Noise2 {
  return createNoise2D(createRng(...seed, 'simplex2').next);
}

export function createSimplex3(...seed: readonly (string | number)[]): Noise3 {
  return createNoise3D(createRng(...seed, 'simplex3').next);
}

export type FbmOptions = {
  readonly octaves: number;
  /** Frequency of the first octave (cycles per unit). */
  readonly frequency?: number;
  /** Frequency multiplier per octave. */
  readonly lacunarity?: number;
  /** Amplitude multiplier per octave (persistence). */
  readonly gain?: number;
};

/** Fractal Brownian motion: summed octaves, normalized back to [-1, 1]. */
export function fbm2(noise: Noise2, x: number, y: number, o: FbmOptions): number {
  const lacunarity = o.lacunarity ?? 2;
  const gain = o.gain ?? 0.5;
  let f = o.frequency ?? 1;
  let amp = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < o.octaves; i++) {
    sum += amp * noise(x * f, y * f);
    norm += amp;
    f *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

export function fbm3(noise: Noise3, x: number, y: number, z: number, o: FbmOptions): number {
  const lacunarity = o.lacunarity ?? 2;
  const gain = o.gain ?? 0.5;
  let f = o.frequency ?? 1;
  let amp = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < o.octaves; i++) {
    sum += amp * noise(x * f, y * f, z * f);
    norm += amp;
    f *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

/**
 * Ridged multifractal in [0, 1]: sharp crests where the noise crosses zero (ridgelines, eroded
 * spurs). Each octave is weighted by the previous one, so detail gathers on the ridges.
 */
export function ridged2(noise: Noise2, x: number, y: number, o: FbmOptions): number {
  const lacunarity = o.lacunarity ?? 2;
  const gain = o.gain ?? 0.5;
  let f = o.frequency ?? 1;
  let amp = 1;
  let weight = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < o.octaves; i++) {
    let n = 1 - Math.abs(noise(x * f, y * f));
    n *= n;
    n *= weight;
    weight = Math.min(1, Math.max(0, n * 2));
    sum += amp * n;
    norm += amp;
    f *= lacunarity;
    amp *= gain;
  }
  return norm > 0 ? sum / norm : 0;
}

export type WarpOptions = FbmOptions & {
  /** How far (in input units) the domain is pushed. */
  readonly amplitude: number;
};

export type Vec2Out = { x: number; y: number };

/**
 * Domain warp (Quilez): offsets (x, y) by two decorrelated fbm fields, so a later lookup at
 * `out` gives organic, folded shapes (river meanders, rock strata). Writes into `out`.
 */
export function warp2(noise: Noise2, x: number, y: number, o: WarpOptions, out: Vec2Out): Vec2Out {
  // Large constant offsets decorrelate the two fields sampled from the same noise.
  const dx = fbm2(noise, x + 17.3, y - 41.9, o);
  const dy = fbm2(noise, x - 63.1, y + 29.7, o);
  out.x = x + o.amplitude * dx;
  out.y = y + o.amplitude * dy;
  return out;
}
