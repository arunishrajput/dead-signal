import { describe, expect, it } from 'vitest';
import { createAudioRng, fillNoise, nextUnit } from './noise';

/** Energy in a band, from a plain DFT over a few bins (small n). */
function bandEnergy(x: Float32Array, fromBin: number, toBin: number): number {
  let total = 0;
  for (let k = fromBin; k < toBin; k++) {
    let re = 0;
    let im = 0;
    for (let n = 0; n < x.length; n++) {
      const a = (-2 * Math.PI * k * n) / x.length;
      re += (x[n] ?? 0) * Math.cos(a);
      im += (x[n] ?? 0) * Math.sin(a);
    }
    total += re * re + im * im;
  }
  return total / (toBin - fromBin);
}

describe('noise', () => {
  it('is deterministic per seed and uniform in [0, 1)', () => {
    const a = createAudioRng(7);
    const b = createAudioRng(7);
    let min = 1;
    let max = 0;
    let sum = 0;
    for (let i = 0; i < 10_000; i++) {
      const x = nextUnit(a);
      expect(x).toBe(nextUnit(b));
      min = Math.min(min, x);
      max = Math.max(max, x);
      sum += x;
    }
    expect(min).toBeGreaterThanOrEqual(0);
    expect(max).toBeLessThan(1);
    expect(sum / 10_000).toBeCloseTo(0.5, 1);
  });

  it('stays within about ±1 for every colour', () => {
    for (const color of ['white', 'pink', 'brown'] as const) {
      const out = new Float32Array(48_000);
      fillNoise(out, color, 3);
      let peak = 0;
      for (const x of out) peak = Math.max(peak, Math.abs(x));
      expect(peak).toBeLessThan(1.6);
      expect(peak).toBeGreaterThan(0.2);
    }
  });

  it('tilts toward the low end: brown more than pink more than white', () => {
    const n = 1024;
    const ratio = (color: 'white' | 'pink' | 'brown'): number => {
      const out = new Float32Array(n);
      fillNoise(out, color, 11);
      return bandEnergy(out, 4, 16) / bandEnergy(out, 256, 268);
    };
    const white = ratio('white');
    const pink = ratio('pink');
    const brown = ratio('brown');
    expect(pink).toBeGreaterThan(white * 3);
    expect(brown).toBeGreaterThan(pink * 3);
  });
});
