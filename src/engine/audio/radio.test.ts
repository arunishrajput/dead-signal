import { describe, expect, it } from 'vitest';
import type { RadioTuning } from './radio';
import { detuneLevel, shaperCurve, staticLevel, whistle } from './radio';

const T: RadioTuning = {
  lowHz: 300,
  highHz: 3400,
  drive: 2.5,
  staticGain: 0.3,
  staticCurve: 1.5,
  crackle: 30,
  fadingHz: 0.3,
  fadingDepth: 0.7,
  lockKhz: 0.3,
  lostKhz: 6,
  whistleHzPerKhz: 900,
  whistleMaxHz: 3200,
  whistleGain: 0.12,
  smoothingS: 0.05,
};

describe('detuneLevel', () => {
  it('is full within the lock, gone by lostKhz, smooth between', () => {
    expect(detuneLevel(0, T)).toBe(1);
    expect(detuneLevel(-0.3, T)).toBe(1);
    expect(detuneLevel(6, T)).toBe(0);
    expect(detuneLevel(9, T)).toBe(0);
    const mid = detuneLevel(3.15, T);
    expect(mid).toBeGreaterThan(0.4);
    expect(mid).toBeLessThan(0.6);
  });
});

describe('whistle', () => {
  it('is silent when locked, rises off it with a pitch from the offset, fades when lost', () => {
    expect(whistle(0.1, T).gain).toBe(0);
    const near = whistle(1.5, T);
    expect(near.hz).toBeCloseTo(1350);
    expect(near.gain).toBeCloseTo(T.whistleGain);
    expect(whistle(10, T).hz).toBe(3200);
    expect(whistle(6, T).gain).toBe(0);
    expect(whistle(-1.5, T).hz).toBeCloseTo(1350);
  });
});

describe('staticLevel', () => {
  it('rises as the signal falls, with interference on top', () => {
    expect(staticLevel(1, 0, T)).toBe(0);
    expect(staticLevel(0, 0, T)).toBeCloseTo(0.3);
    expect(staticLevel(0.5, 0, T)).toBeLessThan(staticLevel(0.25, 0, T));
    expect(staticLevel(1, 0.8, T)).toBeCloseTo(0.24);
  });
});

describe('shaperCurve', () => {
  it('maps ±1 to ±1, is odd and compresses toward the ends', () => {
    const c = shaperCurve(2.5, 101);
    expect(c[0]).toBeCloseTo(-1);
    expect(c[100]).toBeCloseTo(1);
    expect(c[50]).toBeCloseTo(0);
    expect(c[75]).toBeGreaterThan(0.5); // a soft knee lifts the middle
    expect((c[25] ?? 0) + (c[75] ?? 0)).toBeCloseTo(0);
  });
});
