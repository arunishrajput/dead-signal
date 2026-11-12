import { FEAR_TUNING as T } from '@content/tuning/fear';
import { describe, expect, it } from 'vitest';
import type { FearInputs, FearState } from './fear';
import {
  createFearState,
  fear01,
  fearImpulse,
  fearTarget,
  hallucinationPerMin,
  stepFear,
  swayRad,
  yawToward,
} from './fear';

const LIT: FearInputs = {
  dark: false,
  lampLit: false,
  safe: false,
  earsCovered: false,
  creatureM: Number.POSITIVE_INFINITY,
  creatureSeen: false,
  chased: false,
};

/** Steps `seconds` at `hz`, returning whether panic began. */
function run(s: FearState, i: FearInputs, seconds: number, hz = 10): boolean {
  let panicked = false;
  for (let k = 0; k < Math.round(seconds * hz); k++) {
    if (stepFear(s, i, 1 / hz, T).panicked) panicked = true;
  }
  return panicked;
}

describe('fear (GDD §7.8)', () => {
  it('rests at 60 BPM in light with nothing about', () => {
    const s = createFearState(T);
    run(s, LIT, 60);
    expect(s.bpm).toBe(T.bpm.rest);
  });

  it('rises with darkness, then with being alone in it for long', () => {
    const s = createFearState(T);
    run(s, { ...LIT, dark: true }, 30);
    expect(s.bpm).toBeCloseTo(T.bpm.rest + T.target.dark, 0);
    run(s, { ...LIT, dark: true }, T.target.aloneFullS);
    expect(s.bpm).toBeCloseTo(T.bpm.rest + T.target.dark + T.target.alone, 0);
    // A lamp's company wears the alone time down faster than it built up.
    run(s, { ...LIT, lampLit: true }, (30 + T.target.aloneFullS) / T.aloneRecoverRate + 1);
    expect(s.aloneS).toBe(0);
  });

  it('climbs steeply as a creature closes, more when seen, most in a chase, and panics', () => {
    const s = createFearState(T);
    const far = fearTarget(s, { ...LIT, creatureM: 35 }, T);
    const near = fearTarget(s, { ...LIT, creatureM: 8 }, T);
    expect(far).toBeLessThan(T.bpm.rest + 2);
    expect(near).toBeGreaterThan(T.bpm.rest + 30);
    run(s, { ...LIT, dark: true, creatureM: 6, creatureSeen: true }, 10);
    expect(s.bpm).toBeGreaterThan(140);
    const panicked = run(
      s,
      { ...LIT, dark: true, creatureM: 4, creatureSeen: true, chased: true },
      4,
    );
    expect(panicked).toBe(true);
    expect(s.bpm).toBeGreaterThanOrEqual(T.panic.atBpm);
  });

  it('holds a sighting for a few seconds after she is out of sight', () => {
    const s = createFearState(T);
    stepFear(s, { ...LIT, creatureSeen: true }, 0.1, T);
    run(s, LIT, T.target.seenHoldS - 0.5);
    expect(fearTarget(s, LIT, T)).toBe(T.bpm.rest + T.target.seen);
    run(s, LIT, 1);
    expect(fearTarget(s, LIT, T)).toBe(T.bpm.rest);
  });

  it('rises fast and falls slowly, faster at a shrine, with covered ears, or in light', () => {
    const fallTime = (calm: FearInputs): number => {
      const s = createFearState(T);
      fearImpulse(s, 60, T);
      run(s, { ...LIT, dark: true }, 2);
      expect(s.bpm).toBeGreaterThan(110);
      let t = 0;
      while (s.bpm > 80 && t < 120) {
        stepFear(s, calm, 0.1, T);
        t += 0.1;
      }
      return t;
    };
    const dark = fallTime({ ...LIT, dark: true });
    const lit = fallTime(LIT);
    const ears = fallTime({ ...LIT, dark: true, earsCovered: true });
    const safe = fallTime({ ...LIT, safe: true });
    expect(lit).toBeLessThan(dark);
    expect(ears).toBeLessThan(dark);
    expect(safe).toBeLessThan(lit);
    expect(safe).toBeLessThan(ears);
  });

  it('caps spikes and stays within 60–180', () => {
    const s = createFearState(T);
    for (let k = 0; k < 10; k++) fearImpulse(s, 50, T);
    expect(s.spike).toBe(T.spikeMax);
    run(s, { ...LIT, dark: true, creatureM: 1, creatureSeen: true, chased: true }, 20);
    expect(s.bpm).toBeLessThanOrEqual(T.bpm.max);
    run(s, { ...LIT, safe: true }, 120);
    expect(s.bpm).toBeGreaterThanOrEqual(T.bpm.rest);
    expect(s.bpm).toBeLessThan(T.bpm.rest + 1);
  });

  it('panics for 1.2 s, then not again within the cooldown', () => {
    const s = createFearState(T);
    const hunted: FearInputs = {
      ...LIT,
      dark: true,
      creatureM: 2,
      creatureSeen: true,
      chased: true,
    };
    let count = 0;
    let first = -1;
    for (let k = 0; k < 600; k++) {
      if (stepFear(s, hunted, 0.1, T).panicked) {
        count++;
        if (first < 0) first = k;
        expect(s.panicS).toBe(T.panic.durationS);
      }
      if (first >= 0 && k === first + 13) expect(s.panicS).toBe(0);
    }
    // 60 s held at the max: once at the start, then once per cooldown.
    expect(count).toBe(1 + Math.floor((60 - first / 10) / T.panic.cooldownS));
  });

  it('is frame-rate independent', () => {
    const a = createFearState(T);
    const b = createFearState(T);
    const i: FearInputs = { ...LIT, dark: true, creatureM: 10 };
    run(a, i, 5, 10);
    run(b, i, 5, 60);
    expect(a.bpm).toBeCloseTo(b.bpm, 1);
  });

  it('maps the heart to the screen, the sway and the hallucination chance', () => {
    expect(fear01(60, T)).toBe(0);
    expect(fear01(120, T)).toBe(0.5);
    expect(fear01(200, T)).toBe(1);
    expect(swayRad(T.sway.fromBpm, T)).toBe(0);
    expect(swayRad(T.bpm.max, T)).toBeCloseTo((T.sway.maxDeg * Math.PI) / 180, 9);
    expect(hallucinationPerMin(100, T)).toBe(0);
    expect(hallucinationPerMin(180, T)).toBe(T.hallucination.perMinAtMax);
  });

  it('turns toward a sound the shortest way (yaw 0 faces −z, positive turns left)', () => {
    expect(yawToward(0, 0, 0, 0, -10)).toBeCloseTo(0, 9);
    expect(yawToward(0, 0, 0, -10, 0)).toBeCloseTo(Math.PI / 2, 9);
    expect(yawToward(0, 0, 0, 10, 0)).toBeCloseTo(-Math.PI / 2, 9);
    // Facing +x (yaw −π/2), a sound behind-left at −z is a quarter turn left.
    expect(yawToward(0, 0, -Math.PI / 2, 0, -10)).toBeCloseTo(Math.PI / 2, 9);
  });
});
