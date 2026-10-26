import { describe, expect, it } from 'vitest';
import type { ImpulseSpec } from './impulse';
import { renderImpulse } from './impulse';

const SR = 48_000;
const SPEC: ImpulseSpec = {
  lengthS: 2,
  decayS: 1.2,
  predelayS: 0.02,
  brightHz: 6000,
  darkHz: 800,
  tail: 1,
  reflections: [],
  smearS: 0.002,
};

/** RMS (dB) of x over [fromS, toS). */
const levelDb = (x: Float32Array, fromS: number, toS: number): number => {
  let sum = 0;
  let n = 0;
  for (let i = Math.floor(fromS * SR); i < Math.min(x.length, toS * SR); i++) {
    sum += (x[i] ?? 0) ** 2;
    n += 1;
  }
  return 10 * Math.log10(sum / Math.max(1, n) + 1e-30);
};

describe('renderImpulse', () => {
  it('is silent through the predelay, then decays at its RT60', () => {
    const { left } = renderImpulse(SPEC, SR, 1);
    expect(levelDb(left, 0, 0.019)).toBeLessThan(-200);
    // 60 dB over 1.2 s: 30 dB over 0.6 s (allowing for noise and the darkening).
    const early = levelDb(left, 0.05, 0.15);
    const later = levelDb(left, 0.65, 0.75);
    expect(early - later).toBeGreaterThan(24);
    expect(early - later).toBeLessThan(40);
  });

  it('decorrelates the channels and is deterministic per seed', () => {
    const a = renderImpulse(SPEC, SR, 7);
    const b = renderImpulse(SPEC, SR, 7);
    expect(a.left).toEqual(b.left);
    let dot = 0;
    let l2 = 0;
    let r2 = 0;
    for (let i = 0; i < a.left.length; i++) {
      dot += (a.left[i] ?? 0) * (a.right[i] ?? 0);
      l2 += (a.left[i] ?? 0) ** 2;
      r2 += (a.right[i] ?? 0) ** 2;
    }
    expect(Math.abs(dot / Math.sqrt(l2 * r2))).toBeLessThan(0.2);
  });

  it('puts each reflection at its delay, panned', () => {
    const { left, right } = renderImpulse(
      { ...SPEC, tail: 0, reflections: [{ delayS: 0.3, gain: 0.5, pan: -1 }] },
      SR,
      3,
    );
    expect(levelDb(left, 0, 0.319)).toBeLessThan(-200);
    expect(levelDb(left, 0.32, 0.33)).toBeGreaterThan(-40);
    // Hard left: next to nothing on the right.
    expect(levelDb(right, 0.32, 0.33)).toBeLessThan(levelDb(left, 0.32, 0.33) - 40);
  });
});
