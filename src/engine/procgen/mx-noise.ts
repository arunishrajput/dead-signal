/**
 * MaterialX's 3D Perlin noise on the CPU (P9.5): a line-for-line port of three r186's TSL
 * `mx_perlin_noise_float(vec3)` (Bob Jenkins' lookup3 final mix as the lattice hash, MaterialX's
 * 16-direction gradients, quintic fade, ×0.982), so the CPU can ask what a material drew: the
 * terrain's puddles (`mx_noise_float` in `terrain-material.ts`). Unsigned 32-bit arithmetic wraps
 * like the shader's `uint`.
 */

const rotl32 = (x: number, k: number): number => ((x << k) | (x >>> (32 - k))) >>> 0;

/** lookup3's `final(a, b, c)`, returning c. */
function bjfinal(a0: number, b0: number, c0: number): number {
  let a = a0 >>> 0;
  let b = b0 >>> 0;
  let c = c0 >>> 0;
  c = ((c ^ b) - rotl32(b, 14)) >>> 0;
  a = ((a ^ c) - rotl32(c, 11)) >>> 0;
  b = ((b ^ a) - rotl32(a, 25)) >>> 0;
  c = ((c ^ b) - rotl32(b, 16)) >>> 0;
  a = ((a ^ c) - rotl32(c, 4)) >>> 0;
  b = ((b ^ a) - rotl32(a, 14)) >>> 0;
  c = ((c ^ b) - rotl32(b, 24)) >>> 0;
  return c;
}

/** `mx_hash_int(x, y, z)`: the seed is 0xdeadbeef + (3 << 2) + 13, each coordinate added. */
const SEED3 = (0xdeadbeef + (3 << 2) + 13) >>> 0;
export function mxHash3(x: number, y: number, z: number): number {
  return bjfinal(SEED3 + (x >>> 0), SEED3 + (y >>> 0), SEED3 + (z >>> 0));
}

/** `mx_gradient_float(hash, x, y, z)`: one of 12 edge directions (16 with repeats). */
export function mxGradient3(hash: number, x: number, y: number, z: number): number {
  const h = hash & 15;
  const u = h < 8 ? x : y;
  const v = h < 4 ? y : h === 12 || h === 14 ? x : z;
  return (h & 1 ? -u : u) + (h & 2 ? -v : v);
}

const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);

/** `mx_perlin_noise_float(vec3(x, y, z))`, about −1 … 1. */
export function mxPerlinNoise3(x: number, y: number, z: number): number {
  const X = Math.floor(x);
  const Y = Math.floor(y);
  const Z = Math.floor(z);
  const fx = x - X;
  const fy = y - Y;
  const fz = z - Z;
  const u = fade(fx);
  const v = fade(fy);
  const w = fade(fz);
  const g = (dx: number, dy: number, dz: number): number =>
    mxGradient3(mxHash3(X + dx, Y + dy, Z + dz), fx - dx, fy - dy, fz - dz);
  const v0 = g(0, 0, 0);
  const v1 = g(1, 0, 0);
  const v2 = g(0, 1, 0);
  const v3 = g(1, 1, 0);
  const v4 = g(0, 0, 1);
  const v5 = g(1, 0, 1);
  const v6 = g(0, 1, 1);
  const v7 = g(1, 1, 1);
  const s1 = 1 - u;
  const t1 = 1 - v;
  const r1 = 1 - w;
  const result =
    r1 * (t1 * (v0 * s1 + v1 * u) + v * (v2 * s1 + v3 * u)) +
    w * (t1 * (v4 * s1 + v5 * u) + v * (v6 * s1 + v7 * u));
  return 0.982 * result;
}
