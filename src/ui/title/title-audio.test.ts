import { describe, expect, it } from 'vitest';
import { burstEnvelope, TUNING_STATIC } from './title-audio';

describe('burstEnvelope', () => {
  it('rises in a few milliseconds, holds, and falls to silence by the end', () => {
    const env = burstEnvelope(1);
    expect(env[0]).toEqual([0, 0]);
    expect(env[1]?.[0]).toBeLessThan(0.01);
    expect(env[1]?.[1]).toBe(TUNING_STATIC.peak);
    expect(env.at(-1)).toEqual([TUNING_STATIC.durationS, 0]);
    for (let i = 1; i < env.length; i++) {
      expect(env[i]?.[0] ?? 0).toBeGreaterThanOrEqual(env[i - 1]?.[0] ?? 0);
    }
  });

  it('follows the volume and clamps it', () => {
    expect(burstEnvelope(0.5)[1]?.[1]).toBeCloseTo(TUNING_STATIC.peak * 0.5);
    expect(burstEnvelope(3)[1]?.[1]).toBe(TUNING_STATIC.peak);
    expect(burstEnvelope(-1).every(([, g]) => g === 0)).toBe(true);
  });
});
