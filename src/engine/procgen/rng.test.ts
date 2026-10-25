import { describe, expect, it } from 'vitest';
import { createRng, hashSeed } from './rng';

const take = (n: number, f: () => number): number[] => Array.from({ length: n }, f);

describe('seeded RNG', () => {
  it('repeats the same sequence for the same seed', () => {
    const a = createRng('world', 1997);
    const b = createRng('world', 1997);
    expect(take(100, a.next)).toEqual(take(100, b.next));
  });

  it('gives different sequences for different seeds', () => {
    expect(take(4, createRng(1).next)).not.toEqual(take(4, createRng(2).next));
    expect(hashSeed('ab', 'c')).not.toBe(hashSeed('a', 'bc'));
    expect(hashSeed(1)).not.toBe(hashSeed('1x'));
  });

  it('stays in range and is roughly uniform', () => {
    const rng = createRng('uniform');
    const buckets = new Array(10).fill(0);
    for (let i = 0; i < 100_000; i++) {
      const x = rng.next();
      expect(x >= 0 && x < 1).toBe(true);
      buckets[Math.floor(x * 10)]++;
    }
    for (const b of buckets) expect(Math.abs(b - 10_000)).toBeLessThan(400);
  });

  it('draws integers, ranges, picks and normals', () => {
    const rng = createRng('helpers');
    const ints = take(1000, () => rng.int(3, 7));
    expect(new Set(ints)).toEqual(new Set([3, 4, 5, 6]));
    for (let i = 0; i < 100; i++) {
      const r = rng.range(-2, 2);
      expect(r >= -2 && r < 2).toBe(true);
    }
    expect(['a', 'b', 'c']).toContain(rng.pick(['a', 'b', 'c']));
    expect(() => rng.pick([])).toThrow(/empty/);
    const normals = take(20_000, rng.normal);
    const mean = normals.reduce((a, b) => a + b, 0) / normals.length;
    const sd = Math.sqrt(normals.reduce((a, b) => a + (b - mean) ** 2, 0) / normals.length);
    expect(Math.abs(mean)).toBeLessThan(0.03);
    expect(Math.abs(sd - 1)).toBeLessThan(0.03);
  });

  it('forks independent streams that ignore how far the parent has run', () => {
    const a = createRng('world');
    const b = createRng('world');
    take(50, b.next);
    expect(take(10, a.fork('chunk', 3, 4).next)).toEqual(take(10, b.fork('chunk', 3, 4).next));
    expect(take(10, a.fork('chunk', 3, 4).next)).not.toEqual(take(10, a.fork('chunk', 4, 3).next));
  });
});
