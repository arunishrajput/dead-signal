import { describe, expect, it } from 'vitest';
import { mxGradient3, mxHash3, mxPerlinNoise3 } from './mx-noise';

describe('mxPerlinNoise3', () => {
  it('is zero on the integer lattice (Perlin) and bounded', () => {
    expect(mxPerlinNoise3(3, 0, -7)).toBe(0);
    let min = 0;
    let max = 0;
    for (let i = 0; i < 20_000; i++) {
      const n = mxPerlinNoise3(i * 0.137, 0, i * 0.071);
      min = Math.min(min, n);
      max = Math.max(max, n);
    }
    expect(min).toBeGreaterThan(-1.1);
    expect(max).toBeLessThan(1.1);
    expect(max - min).toBeGreaterThan(1);
  });

  it('is continuous', () => {
    for (let i = 0; i < 1000; i++) {
      const x = i * 0.0131;
      expect(Math.abs(mxPerlinNoise3(x + 1e-4, 0.5, x) - mxPerlinNoise3(x, 0.5, x))).toBeLessThan(
        1e-3,
      );
    }
  });

  it('hashes like lookup3 into unsigned 32 bits, negatives wrapping', () => {
    const h = mxHash3(-1, 0, 2);
    expect(Number.isInteger(h)).toBe(true);
    expect(h).toBeGreaterThanOrEqual(0);
    expect(h).toBeLessThan(2 ** 32);
    expect(mxHash3(-1, 0, 2)).toBe(h);
    expect(mxHash3(1, 0, 2)).not.toBe(h);
  });

  it('picks gradients like MaterialX (u ± v from the low four bits)', () => {
    expect(mxGradient3(0, 1, 2, 3)).toBe(3); // u = x, v = y
    expect(mxGradient3(3, 1, 2, 3)).toBe(-3); // both negated
    expect(mxGradient3(12, 1, 2, 3)).toBe(3); // u = y, v = x
    expect(mxGradient3(9, 1, 2, 3)).toBe(1); // u = −y, v = z
  });
});
