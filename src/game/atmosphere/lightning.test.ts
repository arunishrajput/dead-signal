import { LIGHTNING_TUNING } from '@content/tuning/lightning';
import { createRng } from '@engine/procgen/rng';
import type { GameEvents } from '@game/events';
import { createGameEvents } from '@game/events';
import { Vector3 } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { Strike } from './lightning';
import {
  bearingDirection,
  createLightning,
  createStrike,
  MAX_STROKES,
  planStrike,
  strikeBrightness,
  strikeChance,
  strikeDistanceM,
  strikeElevationDeg,
  strikeIntensity,
  strikePeakBrightness,
  thunderDelayS,
  thunderLoudness,
} from './lightning';

const T = LIGHTNING_TUNING;
const STEP = 1 / 60;

/** Samples a strike's light at 60 Hz over its whole duration. */
function samples(strike: Strike): number[] {
  const out: number[] = [];
  for (let t = 0; t <= strike.durationS + STEP; t += STEP) out.push(strikeBrightness(strike, t));
  return out;
}

/** Flashes: rises of the light by more than `swing`, each after a fall by as much. */
function flashes(light: readonly number[], swing: number): number {
  let count = 0;
  let rising = false;
  let extreme = light[0] ?? 0;
  for (const v of light) {
    if (!rising) {
      extreme = Math.min(extreme, v);
      if (v - extreme > swing) {
        count++;
        rising = true;
        extreme = v;
      }
    } else {
      extreme = Math.max(extreme, v);
      if (extreme - v > swing) {
        rising = false;
        extreme = v;
      }
    }
  }
  return count;
}

function setup(o: { rate?: number; gentle?: boolean; seed?: number } = {}) {
  const events = createGameEvents();
  const weather = { values: { lightning: o.rate ?? 0 } } as Parameters<
    typeof createLightning
  >[0]['weather'];
  let gentle = o.gentle ?? false;
  const lightning = createLightning({
    events,
    weather,
    gentle: () => gentle,
    rng: createRng('lightning-test', o.seed ?? 1),
  });
  const struck: GameEvents['lightning:struck'][] = [];
  const thundered: GameEvents['lightning:thundered'][] = [];
  events.on('lightning:struck', (e) => struck.push(e));
  events.on('lightning:thundered', (e) => thundered.push(e));
  return {
    lightning,
    struck,
    thundered,
    setGentle: (on: boolean) => {
      gentle = on;
    },
  };
}

describe('lightning tuning', () => {
  it('fits the strike buffer and keeps photosensitivity mode under one flash a second', () => {
    expect(T.flash.strokes[1]).toBeLessThanOrEqual(MAX_STROKES);
    expect(T.flash.strokes[0]).toBeGreaterThanOrEqual(1);
    expect(T.gentle.minGapS).toBeGreaterThanOrEqual(1);
    // A gentle swell takes longer than a second to rise and fall.
    expect(T.gentle.attackS + T.gentle.decayS).toBeGreaterThan(1);
    expect(T.gentle.peak).toBeLessThan(1);
  });
});

describe('strike geometry and sound', () => {
  it('is as bright as 1 at the reference distance, inversely farther, within its clamp', () => {
    expect(strikeIntensity(T.intensity.referenceM, T)).toBeCloseTo(1);
    expect(strikeIntensity(T.intensity.referenceM * 2, T)).toBeCloseTo(0.5);
    expect(strikeIntensity(1, T)).toBe(T.intensity.max);
    expect(strikeIntensity(1e6, T)).toBe(T.intensity.min);
  });

  it('lights from the cloud base over the strike, clamped', () => {
    const atBase = strikeElevationDeg(T.cloudBaseM, T);
    expect(atBase).toBeCloseTo(45);
    expect(strikeElevationDeg(1, T)).toBe(T.elevationDeg[1]);
    expect(strikeElevationDeg(1e6, T)).toBe(T.elevationDeg[0]);
    expect(strikeElevationDeg(3000, T)).toBeLessThan(atBase);
  });

  it('points along compass bearings: 0 north (+Z), 90 east (+X)', () => {
    const v = new Vector3();
    bearingDirection(0, 0, v);
    expect(v.z).toBeCloseTo(1);
    bearingDirection(90, 0, v);
    expect(v.x).toBeCloseTo(1);
    bearingDirection(225, 30, v);
    expect(v.length()).toBeCloseTo(1);
    expect(v.y).toBeCloseTo(0.5);
    expect(v.x).toBeLessThan(0);
    expect(v.z).toBeLessThan(0);
  });

  it('thunders by the speed of sound, quieter with distance', () => {
    expect(thunderDelayS(343, T)).toBeCloseTo(1);
    expect(thunderDelayS(3430, T)).toBeCloseTo(10);
    expect(thunderLoudness(100, T)).toBe(1);
    expect(thunderLoudness(T.thunder.referenceM * 4, T)).toBeCloseTo(0.25);
  });

  it('strikes uniformly over the ring’s area: close strikes are rarer', () => {
    expect(strikeDistanceM(0, T)).toBeCloseTo(T.strikes.minDistanceM);
    expect(strikeDistanceM(1, T)).toBeCloseTo(T.strikes.maxDistanceM);
    const mid = (T.strikes.minDistanceM + T.strikes.maxDistanceM) / 2;
    expect(strikeDistanceM(0.5, T)).toBeGreaterThan(mid);
  });

  it('turns a rate a minute into a chance per step', () => {
    expect(strikeChance(0, 1)).toBe(0);
    expect(strikeChance(4, 0)).toBe(0);
    expect(strikeChance(4, STEP)).toBeCloseTo((4 * STEP) / 60, 5);
    expect(strikeChance(60, 60)).toBeCloseTo(1, 6);
  });
});

describe('strikePeakBrightness', () => {
  it('finds the brightest moment of a strike, at least what 60 Hz sampling sees', () => {
    const rng = createRng('peak', 5);
    for (let n = 0; n < 20; n++) {
      const s = planStrike(rng, { distanceM: 2500 }, false, T, createStrike());
      const peak = strikePeakBrightness(s);
      expect(peak).toBeGreaterThanOrEqual(Math.max(...samples(s)) - 1e-9);
      expect(peak).toBeGreaterThanOrEqual(s.intensity * 0.99);
    }
    const gentle = planStrike(createRng('g'), { distanceM: 2500 }, true, T, createStrike());
    expect(strikePeakBrightness(gentle)).toBeLessThan(
      strikePeakBrightness(
        planStrike(createRng('g'), { distanceM: 2500 }, false, T, createStrike()),
      ),
    );
  });
});

describe('planStrike and strikeBrightness', () => {
  it('plans a return stroke and weaker restrikes, then the cloud’s afterglow', () => {
    const rng = createRng('plan', 3);
    for (let n = 0; n < 50; n++) {
      const s = planStrike(rng, {}, false, T, createStrike());
      expect(s.strokeCount).toBeGreaterThanOrEqual(T.flash.strokes[0]);
      expect(s.strokeCount).toBeLessThanOrEqual(T.flash.strokes[1]);
      expect(s.distanceM).toBeGreaterThanOrEqual(T.strikes.minDistanceM);
      expect(s.distanceM).toBeLessThanOrEqual(T.strikes.maxDistanceM);
      expect(s.strokes[0]?.peak).toBeCloseTo(s.intensity);
      for (let i = 1; i < s.strokeCount; i++) {
        const prev = s.strokes[i - 1] as Strike['strokes'][number];
        const stroke = s.strokes[i] as Strike['strokes'][number];
        expect(stroke.peak).toBeLessThan(s.intensity);
        expect(stroke.atS - prev.atS).toBeGreaterThanOrEqual(T.flash.gapS[0] - 1e-9);
        expect(stroke.atS - prev.atS).toBeLessThanOrEqual(T.flash.gapS[1] + 1e-9);
      }
      expect(s.afterglow.peak).toBeCloseTo(s.intensity * T.flash.afterglow.share);
    }
  });

  it('takes the Director’s bearing, distance and intensity', () => {
    const s = planStrike(
      createRng('d'),
      { bearingDeg: 200, distanceM: 800, intensity: 1.2 },
      false,
      T,
      createStrike(),
    );
    expect(s.bearingDeg).toBe(200);
    expect(s.distanceM).toBe(800);
    expect(s.intensity).toBe(1.2);
  });

  it('is dark before and after the strike, brightest on its first stroke', () => {
    const s = planStrike(createRng('b', 5), { distanceM: 2500 }, false, T, createStrike());
    expect(strikeBrightness(s, -0.01)).toBe(0);
    expect(strikeBrightness(s, s.durationS + 0.01)).toBe(0);
    const peakAt = T.flash.attackS;
    expect(strikeBrightness(s, peakAt)).toBeGreaterThan(s.intensity);
    const light = samples(s);
    expect(Math.max(...light)).toBeLessThan(s.intensity * 3);
    // It dies away: the last tenth of its duration is near dark.
    expect(light[light.length - 2] ?? 1).toBeLessThan(0.01);
  });

  it('in photosensitivity mode: one smooth swell, much dimmer, no restrikes', () => {
    const rng = createRng('g', 9);
    const normal = planStrike(rng, { distanceM: 2000 }, false, T, createStrike());
    const gentle = planStrike(rng, { distanceM: 2000 }, true, T, createStrike());
    expect(gentle.strokeCount).toBe(1);
    expect(gentle.afterglow.peak).toBe(0);
    const n = samples(normal);
    const g = samples(gentle);
    expect(Math.max(...g)).toBeLessThan(Math.max(...n) * 0.4);
    expect(Math.max(...g)).toBeCloseTo(gentle.intensity * T.gentle.peak, 2);
    // Smooth: it rises over the attack (no jump between 60 Hz frames bigger than a tenth of it).
    let biggestStep = 0;
    for (let i = 1; i < g.length; i++)
      biggestStep = Math.max(biggestStep, Math.abs((g[i] ?? 0) - (g[i - 1] ?? 0)));
    expect(biggestStep).toBeLessThan(Math.max(...g) * 0.1);
    // The normal strike flickers; the gentle one is one flash.
    expect(flashes(n, 0.1)).toBeGreaterThanOrEqual(2);
    expect(flashes(g, 0.05)).toBe(1);
  });
});

describe('createLightning', () => {
  it('strikes for the Director at once, and its thunder arrives by the speed of sound', () => {
    const { lightning, struck, thundered } = setup();
    lightning.strike({ bearingDeg: 90, distanceM: 686 });
    expect(struck).toEqual([
      expect.objectContaining({ bearingDeg: 90, distanceM: 686, cause: 'director' }),
    ]);
    expect(lightning.direction.x).toBeGreaterThan(0.5);
    expect(lightning.pendingThunder).toBe(1);
    lightning.tick(0.02);
    expect(lightning.flash).toBeGreaterThan(0.5);
    for (let t = 0; t < 1.9; t += 0.1) lightning.tick(0.1);
    expect(thundered).toHaveLength(0);
    lightning.tick(0.2);
    expect(thundered).toEqual([{ bearingDeg: 90, distanceM: 686, loudness: 1 }]);
    expect(lightning.pendingThunder).toBe(0);
    // The cloud's afterglow outlasts the thunder of a near strike; then it's dark.
    for (let t = 0; t < lightning.current.durationS; t += 0.1) lightning.tick(0.1);
    expect(lightning.flash).toBe(0);
  });

  it('stops while paused (no time passes)', () => {
    const { lightning, thundered } = setup();
    lightning.strike({ distanceM: 343 });
    lightning.tick(0.02);
    const flash = lightning.flash;
    for (let i = 0; i < 100; i++) lightning.tick(0);
    expect(lightning.flash).toBe(flash);
    expect(thundered).toHaveLength(0);
  });

  it('strikes at the weather’s rate, never two within the minimum gap', () => {
    const { lightning, struck } = setup({ rate: 12 });
    const at: number[] = [];
    let t = 0;
    let seen = 0;
    for (let i = 0; i < 600 * 60; i++) {
      lightning.tick(STEP);
      t += STEP;
      if (struck.length > seen) {
        seen = struck.length;
        at.push(t);
      }
    }
    // 10 minutes at 12 a minute, each wait lengthened by the gap: 600 s / (4 + 5 s) ≈ 67.
    expect(struck.length).toBeGreaterThan(50);
    expect(struck.length).toBeLessThan(85);
    expect(struck.every((e) => e.cause === 'weather')).toBe(true);
    for (let i = 1; i < at.length; i++) {
      expect((at[i] ?? 0) - (at[i - 1] ?? 0)).toBeGreaterThanOrEqual(T.strikes.minGapS - 1e-6);
    }
  });

  it('holds off the weather’s strikes while suppressed, but the Director’s still land', () => {
    const { lightning, struck } = setup({ rate: 30 });
    lightning.suppress(true);
    for (let i = 0; i < 120 * 60; i++) lightning.tick(STEP);
    expect(struck).toHaveLength(0);
    lightning.strike();
    expect(struck).toHaveLength(1);
    lightning.suppress(false);
    for (let i = 0; i < 60 * 60; i++) lightning.tick(STEP);
    expect(struck.length).toBeGreaterThan(1);
  });

  it('spaces strikes further apart in photosensitivity mode', () => {
    const { lightning, struck } = setup({ rate: 30, gentle: true });
    const at: number[] = [];
    let t = 0;
    for (let i = 0; i < 300 * 60; i++) {
      const before = struck.length;
      lightning.tick(STEP);
      t += STEP;
      if (struck.length > before) at.push(t);
    }
    expect(at.length).toBeGreaterThan(5);
    for (let i = 1; i < at.length; i++) {
      expect((at[i] ?? 0) - (at[i - 1] ?? 0)).toBeGreaterThanOrEqual(T.gentle.minGapS - 1e-6);
    }
    expect(lightning.current.gentle).toBe(true);
  });

  it('never strikes in weather without lightning', () => {
    const { lightning, struck } = setup({ rate: 0 });
    for (let i = 0; i < 600 * 60; i++) lightning.tick(STEP);
    expect(struck).toHaveLength(0);
    expect(lightning.flash).toBe(0);
  });
});
