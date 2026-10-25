import type { Rng } from './rng';

/**
 * Tileable 2D gradient (Perlin) noise on a `sizePx`² grid with `cells` lattice cells per side:
 * the lattice wraps, so the image tiles seamlessly. Values in about [−1, 1]. Baked into textures
 * for shaders that need cheap noise (one texture fetch instead of a few hundred ALU ops of hashed
 * gradient noise per octave).
 */
export function periodicNoise2(sizePx: number, cells: number, rng: Rng): Float32Array {
  const gx = new Float32Array(cells * cells);
  const gy = new Float32Array(cells * cells);
  for (let k = 0; k < cells * cells; k++) {
    const a = rng.next() * Math.PI * 2;
    gx[k] = Math.cos(a);
    gy[k] = Math.sin(a);
  }
  const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
  const out = new Float32Array(sizePx * sizePx);
  for (let j = 0; j < sizePx; j++) {
    const y = ((j + 0.5) / sizePx) * cells;
    const y0 = Math.floor(y);
    const fy = y - y0;
    const r0 = y0 % cells;
    const r1 = (y0 + 1) % cells;
    for (let i = 0; i < sizePx; i++) {
      const x = ((i + 0.5) / sizePx) * cells;
      const x0 = Math.floor(x);
      const fx = x - x0;
      const c0 = x0 % cells;
      const c1 = (x0 + 1) % cells;
      const dot = (c: number, r: number, dx: number, dy: number): number =>
        (gx[r * cells + c] ?? 0) * dx + (gy[r * cells + c] ?? 0) * dy;
      const n00 = dot(c0, r0, fx, fy);
      const n10 = dot(c1, r0, fx - 1, fy);
      const n01 = dot(c0, r1, fx, fy - 1);
      const n11 = dot(c1, r1, fx - 1, fy - 1);
      const u = fade(fx);
      const v = fade(fy);
      const a = n00 + (n10 - n00) * u;
      const b = n01 + (n11 - n01) * u;
      // 2D Perlin noise peaks at about ±√½: scale to about ±1.
      out[i + j * sizePx] = (a + (b - a) * v) * Math.SQRT2;
    }
  }
  return out;
}

/**
 * Four channels of `periodicNoise2` (one RNG fork each) packed as RGBA bytes, 0–255 for −1…1: the
 * data of the shared noise texture (`engine/render/tsl/noise-texture.ts`), also sampled on the CPU
 * (`sampleNoiseRgba`) so CPU and GPU agree.
 */
export function bakeNoiseRgba(sizePx: number, cells: number, rng: Rng): Uint8Array {
  const data = new Uint8Array(sizePx * sizePx * 4);
  for (let c = 0; c < 4; c++) {
    const channel = periodicNoise2(sizePx, cells, rng.fork('channel', c));
    for (let i = 0; i < channel.length; i++) {
      const v = Math.round(((channel[i] ?? 0) * 0.5 + 0.5) * 255);
      data[i * 4 + c] = Math.min(255, Math.max(0, v));
    }
  }
  return data;
}

/**
 * One channel of baked RGBA noise at texture coordinates (u, v), bilinear with wrapping, in
 * [0, 1]: what a GPU sampler with linear filtering and repeat wrapping returns at mip 0.
 */
export function sampleNoiseRgba(
  data: Uint8Array,
  sizePx: number,
  u: number,
  v: number,
  channel: number,
): number {
  const x = u * sizePx - 0.5;
  const y = v * sizePx - 0.5;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const fx = x - x0;
  const fy = y - y0;
  const at = (i: number, j: number): number => {
    const ii = ((i % sizePx) + sizePx) % sizePx;
    const jj = ((j % sizePx) + sizePx) % sizePx;
    return (data[(ii + jj * sizePx) * 4 + channel] ?? 0) / 255;
  };
  const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * fx;
  const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * fx;
  return a + (b - a) * fy;
}
