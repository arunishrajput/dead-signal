import { describe, expect, it } from 'vitest';
import { periodicNoise2 } from './periodic-noise';
import { createRng } from './rng';

describe('periodicNoise2', () => {
  const size = 64;
  const noise = periodicNoise2(size, 8, createRng('test'));
  const at = (i: number, j: number): number =>
    noise[((i + size) % size) + ((j + size) % size) * size] ?? 0;

  it('stays within about ±1 and uses most of that range', () => {
    let min = Infinity;
    let max = -Infinity;
    for (const v of noise) {
      min = Math.min(min, v);
      max = Math.max(max, v);
    }
    expect(min).toBeGreaterThan(-1.05);
    expect(max).toBeLessThan(1.05);
    expect(max - min).toBeGreaterThan(1);
  });

  it('tiles: across the wrap it changes no more than between neighbours inside', () => {
    let inside = 0;
    let across = 0;
    for (let j = 0; j < size; j++) {
      inside = Math.max(inside, Math.abs(at(31, j) - at(32, j)));
      across = Math.max(across, Math.abs(at(size - 1, j) - at(0, j)));
    }
    expect(across).toBeLessThan(inside * 2 + 0.05);
  });

  it('is deterministic per seed', () => {
    expect(periodicNoise2(size, 8, createRng('test'))).toEqual(noise);
    expect(periodicNoise2(size, 8, createRng('other'))).not.toEqual(noise);
  });
});
