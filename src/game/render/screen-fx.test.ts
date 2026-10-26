import { POST_TUNING } from '@content/tuning/post';
import { describe, expect, it } from 'vitest';
import { approach, fearBpm, fearLevels, heartbeatPulse } from './screen-fx';

const T = POST_TUNING.fear;

describe('fear to heart rate', () => {
  it('spans GDD §7.8’s 60–180 BPM', () => {
    expect(fearBpm(0)).toBe(60);
    expect(fearBpm(1)).toBe(180);
    expect(fearBpm(2)).toBe(180);
  });

  it('leaves the screen alone below 100 BPM, then the dread, then the fringe', () => {
    expect(fearLevels(90)).toEqual({ dread: 0, fringe: 0 });
    const mid = fearLevels(T.fringeFromBpm);
    expect(mid.dread).toBeGreaterThan(0);
    expect(mid.fringe).toBe(0);
    expect(fearLevels(180)).toEqual({ dread: 1, fringe: 1 });
  });

  it('rises smoothly: no step anywhere along the slider', () => {
    let last = fearLevels(fearBpm(0));
    for (let f = 0.01; f <= 1; f += 0.01) {
      const now = fearLevels(fearBpm(f));
      expect(now.dread - last.dread).toBeLessThan(0.05);
      expect(now.fringe - last.fringe).toBeLessThan(0.05);
      expect(now.dread).toBeGreaterThanOrEqual(last.dread);
      last = now;
    }
  });
});

describe('heartbeatPulse', () => {
  it('peaks on the lub, again softer on the dub, and rests between beats', () => {
    expect(heartbeatPulse(0)).toBeCloseTo(1, 2);
    expect(heartbeatPulse(T.pulse.dubAt)).toBeCloseTo(T.pulse.dubGain, 1);
    expect(heartbeatPulse(0.65)).toBeLessThan(0.05);
    expect(heartbeatPulse(1.0)).toBeCloseTo(heartbeatPulse(0), 6);
    expect(heartbeatPulse(0.99)).toBeGreaterThan(0.5);
  });
});

describe('approach', () => {
  it('eases toward the target independent of the frame rate', () => {
    let a = 0;
    for (let i = 0; i < 60; i++) a = approach(a, 1, 0.5, 1 / 60);
    let b = 0;
    for (let i = 0; i < 120; i++) b = approach(b, 1, 0.5, 1 / 120);
    expect(a).toBeCloseTo(b, 6);
    expect(a).toBeCloseTo(1 - Math.exp(-2), 6);
    expect(approach(0.3, 1, 0, 0.016)).toBe(1);
  });
});
