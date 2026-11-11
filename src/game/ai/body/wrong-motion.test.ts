import { CHUDAIL_BODY_TUNING } from '@content/creatures/chudail-body';
import { describe, expect, it } from 'vitest';
import type { WrongLayers } from './wrong-motion';
import {
  cadenceScale,
  createWrongLayers,
  stepWrong,
  stuttering,
  twitchAngle,
} from './wrong-motion';

const T = CHUDAIL_BODY_TUNING.wrong;

/** Samples the layers at fixed instants while stepping at `dt`. */
function run(seed: number, dt: number, wrongness: number, seconds: number) {
  const w = createWrongLayers(seed);
  const samples: { held: boolean; twitch: number }[] = [];
  let next = 0;
  for (let t = 0; t <= seconds + 1e-9; t += dt) {
    stepWrong(w, T, t, wrongness);
    // Sample every 0.25 s exactly (both frame rates hit these instants).
    while (next <= t + 1e-9) {
      samples.push({ held: stuttering(w, next), twitch: twitchAngle(w, T, next) });
      next += 0.25;
    }
  }
  return { w, samples };
}

const events = (w: WrongLayers) => ({ stutters: w.stutters, twitches: w.twitches });

describe('wrong-motion layers', () => {
  it('fire the same events at the same times at any frame rate', () => {
    const a = run(7, 1 / 40, 0.9, 30);
    const b = run(7, 1 / 200, 0.9, 30);
    expect(events(a.w)).toEqual(events(b.w));
    expect(a.w.stutterFromS).toBe(b.w.stutterFromS);
    expect(a.w.twitchAtS).toBe(b.w.twitchAtS);
    expect(a.w.twitchRad).toBe(b.w.twitchRad);
    expect(a.samples.length).toBe(b.samples.length);
    a.samples.forEach((s, i) => {
      expect(s.held).toBe(b.samples[i]?.held);
      expect(s.twitch).toBeCloseTo(b.samples[i]?.twitch ?? Number.NaN, 12);
    });
  });

  it('differ between seeds, and do nothing at wrongness 0', () => {
    const a = run(7, 1 / 60, 0.9, 30);
    const b = run(8, 1 / 60, 0.9, 30);
    expect(a.w.twitchAtS).not.toBe(b.w.twitchAtS);
    const calm = run(7, 1 / 60, 0, 30);
    expect(events(calm.w)).toEqual({ stutters: 0, twitches: 0 });
    expect(calm.samples.every((s) => !s.held && s.twitch === 0)).toBe(true);
  });

  it('grow more frequent with wrongness', () => {
    const low = run(3, 1 / 60, 0.25, 120);
    const high = run(3, 1 / 60, 1, 120);
    expect(high.w.stutters).toBeGreaterThan(low.w.stutters);
    expect(high.w.twitches).toBeGreaterThan(low.w.twitches);
    // Roughly the tuning's mean gaps at wrongness 1.
    expect(high.w.twitches).toBeGreaterThan(120 / (T.twitch.meanGapS * 2));
  });

  it('holds stutters for the tuned time, and decays twitches from their snap', () => {
    const { w } = run(11, 1 / 60, 1, 20);
    const held = w.stutterUntilS - w.stutterFromS;
    expect(held).toBeGreaterThanOrEqual(T.stutter.holdS.min);
    expect(held).toBeLessThanOrEqual(T.stutter.holdS.max);
    expect(twitchAngle(w, T, w.twitchAtS)).toBe(w.twitchRad);
    expect(twitchAngle(w, T, w.twitchAtS + T.twitch.decayS)).toBeCloseTo(w.twitchRad / Math.E, 12);
    expect(w.twitchRad).toBeLessThanOrEqual((T.twitch.maxDeg * Math.PI) / 180);
  });

  it('scales each cycle’s cadence by a fixed draw within the jitter', () => {
    const w = createWrongLayers(5);
    const scales = Array.from({ length: 50 }, (_, c) => cadenceScale(w, T, c, 1));
    expect(scales.every((s) => Math.abs(s - 1) <= T.cadenceJitter)).toBe(true);
    expect(new Set(scales).size).toBeGreaterThan(40);
    expect(cadenceScale(w, T, 3, 1)).toBe(scales[3]);
    expect(cadenceScale(w, T, 3, 0)).toBe(1);
  });
});
