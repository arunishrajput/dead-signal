import { describe, expect, it } from 'vitest';
import type { AwarenessTuning, HearingTuning, SightTuning } from './perception';
import {
  AWARENESS_HYSTERESIS,
  awarenessLevel,
  hearingStrength,
  inCone,
  integrateAwareness,
  lightExposure,
  sightRangeM,
  sightWeight,
} from './perception';

// Local fixtures matching the Chudail's senses in GDD §8.1 (her own content comes with P13.7).
const SIGHT: SightTuning = {
  coneDeg: 75,
  rangeM: 30,
  litRangeM: 40,
  crouchDarkRangeM: 6,
  edgeWeight: 0.35,
  closeM: 1.5,
};
const HEARING: HearingTuning = { radiusScale: 1.3, occlusionFactor: 0.6 };
const AWARENESS: AwarenessTuning = {
  sightGainPerS: 0.5,
  distanceFalloffPow: 1,
  distanceFloor: 0.2,
  hearingImpulse: 0.35,
  holdS: 4,
  decayPerS: 0.1,
  suspicious: 0.3,
  alerted: 0.75,
};

const DEG = Math.PI / 180;
const EYE = { x: 0, y: 1.6, z: 0 };

/** A point `distM` away from the origin, `angleDeg` off the −z forward (positive: to the left). */
function at(distM: number, angleDeg: number, y = 1.6): { x: number; y: number; z: number } {
  const a = angleDeg * DEG;
  return { x: -Math.sin(a) * distM, y, z: -Math.cos(a) * distM };
}

describe('inCone', () => {
  it('sees straight ahead along −z at yaw 0 and not behind', () => {
    expect(inCone(EYE, 0, at(10, 0), 75)).toBe(true);
    expect(inCone(EYE, 0, at(10, 180), 75)).toBe(false);
    expect(inCone(EYE, 0, at(10, 90), 75)).toBe(false);
  });

  it('has a half angle of coneDeg / 2 on both sides', () => {
    expect(inCone(EYE, 0, at(10, 37), 75)).toBe(true);
    expect(inCone(EYE, 0, at(10, -37), 75)).toBe(true);
    expect(inCone(EYE, 0, at(10, 38), 75)).toBe(false);
    expect(inCone(EYE, 0, at(10, -38), 75)).toBe(false);
    expect(inCone(EYE, 0, at(10, 37.5), 75)).toBe(true);
  });

  it('turns with the yaw: positive yaw turns left (toward −x)', () => {
    const left = { x: -10, y: 1.6, z: 0 };
    expect(inCone(EYE, 0, left, 75)).toBe(false);
    expect(inCone(EYE, Math.PI / 2, left, 75)).toBe(true);
    expect(inCone(EYE, -Math.PI / 2, left, 75)).toBe(false);
  });

  it('is horizontal: height above or below does not matter', () => {
    expect(inCone(EYE, 0, at(10, 30, 40), 75)).toBe(true);
    expect(inCone(EYE, 0, at(10, 30, -40), 75)).toBe(true);
    expect(inCone(EYE, 0, at(10, 40, 1.6), 75)).toBe(false);
    expect(inCone(EYE, 0, { x: 0, y: 30, z: 0 }, 75)).toBe(true);
  });
});

describe('sightRangeM', () => {
  it('reproduces the GDD ranges: 30 m dark, 40 m lit, 6 m crouched in darkness', () => {
    expect(sightRangeM(SIGHT, { light01: 0, crouched: false })).toBe(30);
    expect(sightRangeM(SIGHT, { light01: 1, crouched: false })).toBe(40);
    expect(sightRangeM(SIGHT, { light01: 0, crouched: true })).toBe(6);
  });

  it('interpolates by light, and a lit torch gives a crouched player away all the same', () => {
    expect(sightRangeM(SIGHT, { light01: 0.5, crouched: false })).toBe(35);
    expect(sightRangeM(SIGHT, { light01: 1, crouched: true })).toBe(40);
    expect(sightRangeM(SIGHT, { light01: 0.5, crouched: true })).toBe(23);
  });

  it('clamps light outside 0–1', () => {
    expect(sightRangeM(SIGHT, { light01: 2, crouched: false })).toBe(40);
    expect(sightRangeM(SIGHT, { light01: -1, crouched: true })).toBe(6);
  });
});

describe('sightWeight', () => {
  const w = (target: { x: number; y: number; z: number }, range = 30) =>
    sightWeight(SIGHT, AWARENESS, EYE, 0, target, range);

  it('is 0 outside the cone and beyond range', () => {
    expect(w(at(10, 60))).toBe(0);
    expect(w(at(10, 180))).toBe(0);
    expect(w(at(31, 0))).toBe(0);
    expect(w(at(5, 0), 4)).toBe(0);
  });

  it('notices a target within touching distance whatever the cone', () => {
    expect(w(at(1.2, 180))).toBe(1);
    expect(w(at(1.5, 90))).toBe(1);
  });

  it('falls off with distance as (1 − d/range)^pow, not below the floor', () => {
    expect(w(at(6, 0))).toBeCloseTo(0.8, 6);
    expect(w(at(15, 0))).toBeCloseTo(0.5, 6);
    expect(w(at(27, 0))).toBeCloseTo(0.2, 6);
    expect(w(at(29.9, 0))).toBeCloseTo(0.2, 6);
    const squared = { ...AWARENESS, distanceFalloffPow: 2 };
    expect(sightWeight(SIGHT, squared, EYE, 0, at(15, 0), 30)).toBeCloseTo(0.25, 6);
  });

  it('weights the cone’s edge by edgeWeight and its centre by 1', () => {
    const centre = w(at(15, 0));
    const edge = w(at(15, 37.49));
    const half = w(at(15, 18.75));
    expect(edge / centre).toBeCloseTo(SIGHT.edgeWeight, 2);
    expect(half / centre).toBeCloseTo((1 + SIGHT.edgeWeight) / 2, 6);
  });

  it('measures distance in 3D', () => {
    // 10 m ahead and 10 m up is 14.14 m away.
    const up = w({ x: 0, y: 11.6, z: -10 });
    expect(up).toBeCloseTo(1 - (Math.SQRT2 * 10) / 30, 6);
  });

  it('respects the range it is given (crouched in the dark: 6 m)', () => {
    const range = sightRangeM(SIGHT, { light01: 0, crouched: true });
    expect(w(at(5, 0), range)).toBeGreaterThan(0);
    expect(w(at(7, 0), range)).toBe(0);
  });
});

describe('hearingStrength', () => {
  it('scales the radius by 1.3 (the Chudail’s excellent hearing)', () => {
    // A walk is 4 m (GDD §7.4): she hears it to 5.2 m.
    expect(hearingStrength(HEARING, 4, 5, 0, 0)).toBeGreaterThan(0);
    expect(hearingStrength(HEARING, 4, 5.3, 0, 0)).toBe(0);
    // A sprint (16 m) to 20.8 m.
    expect(hearingStrength(HEARING, 16, 20.7, 0, 4)).toBeGreaterThan(0);
    expect(hearingStrength(HEARING, 16, 20.8, 0, 4)).toBe(0);
  });

  it('falls linearly from 1 at the source to 0 at the effective radius', () => {
    expect(hearingStrength(HEARING, 10, 0, 0, 0)).toBe(1);
    expect(hearingStrength(HEARING, 10, 6.5, 0, 0)).toBeCloseTo(0.5, 6);
  });

  it('shrinks the radius by the occlusion factor per blocked ray', () => {
    // 10 m × 1.3 = 13 m open; one blocked ray: 7.8 m; two: 4.68 m.
    expect(hearingStrength(HEARING, 10, 7.7, 1, 4)).toBeGreaterThan(0);
    expect(hearingStrength(HEARING, 10, 7.9, 1, 4)).toBe(0);
    expect(hearingStrength(HEARING, 10, 4.6, 2, 4)).toBeGreaterThan(0);
    expect(hearingStrength(HEARING, 10, 4.7, 2, 4)).toBe(0);
    expect(hearingStrength(HEARING, 10, 3.9, 1, 4)).toBeCloseTo(0.5, 6);
  });

  it('never counts more blocked rays than were cast', () => {
    expect(hearingStrength(HEARING, 10, 3, 9, 2)).toBe(hearingStrength(HEARING, 10, 3, 2, 2));
    expect(hearingStrength(HEARING, 10, 3, 3, 0)).toBe(hearingStrength(HEARING, 10, 3, 0, 0));
  });

  it('is 0 for a silent noise', () => {
    expect(hearingStrength(HEARING, 0, 0, 0, 0)).toBe(0);
  });
});

describe('integrateAwareness', () => {
  /** Runs `seconds` in steps of `dt`, with `sight` throughout and an optional noise on the first step. */
  function run(
    start: number,
    seconds: number,
    dt: number,
    sight: number,
    heardFirst = 0,
    since0 = 0,
  ): number {
    let a = start;
    let since = since0;
    const steps = Math.round(seconds / dt);
    for (let i = 0; i < steps; i++) {
      const heard = i === 0 ? heardFirst : 0;
      since = sight > 0 || heard > 0 ? 0 : since + dt;
      a = integrateAwareness(AWARENESS, a, sight, heard, dt, since);
    }
    return a;
  }

  it('fills under steady full sight in 1 / sightGainPerS seconds', () => {
    expect(run(0, 1, 0.1, 1)).toBeCloseTo(0.5, 6);
    expect(run(0, 2, 0.1, 1)).toBeCloseTo(1, 6);
    // Half-weighted sight (the cone's edge, far) fills half as fast.
    expect(run(0, 2, 0.1, 0.5)).toBeCloseTo(0.5, 6);
  });

  it('adds one impulse per noise heard, scaled by its strength', () => {
    expect(integrateAwareness(AWARENESS, 0, 0, 1, 0.1, 0)).toBeCloseTo(0.35, 6);
    expect(integrateAwareness(AWARENESS, 0.2, 0, 0.5, 0.1, 0)).toBeCloseTo(0.375, 6);
  });

  it('holds for holdS after the last stimulus, then decays at decayPerS', () => {
    // 0.8 held 4 s, then 3 s of decay at 0.1/s.
    expect(run(0.8, 4, 0.1, 0)).toBeCloseTo(0.8, 6);
    expect(run(0.8, 7, 0.1, 0)).toBeCloseTo(0.5, 6);
    // Already past the hold: decays at once.
    expect(integrateAwareness(AWARENESS, 0.5, 0, 0, 1, 10)).toBeCloseTo(0.4, 6);
    // A tick that straddles the end of the hold decays only for the part past it.
    expect(integrateAwareness(AWARENESS, 0.5, 0, 0, 1, 4.25)).toBeCloseTo(0.475, 6);
  });

  it('clamps to 0–1', () => {
    expect(run(0.9, 5, 0.1, 1)).toBe(1);
    expect(integrateAwareness(AWARENESS, 0.9, 0, 1, 0.1, 0)).toBe(1);
    expect(run(0.2, 60, 0.1, 0)).toBe(0);
  });

  it('is frame-rate independent: 10 × 0.1 s equals 100 × 0.01 s', () => {
    expect(run(0, 1, 0.01, 0.7)).toBeCloseTo(run(0, 1, 0.1, 0.7), 9);
    // Sight then darkness through the hold and into decay.
    const scenario = (dt: number) => run(run(0, 1.2, dt, 1, 1), 7.3, dt, 0);
    expect(scenario(0.01)).toBeCloseTo(scenario(0.1), 9);
    expect(scenario(1 / 60)).toBeCloseTo(scenario(0.1), 9);
  });

  it('does nothing over a zero or negative step', () => {
    expect(integrateAwareness(AWARENESS, 0.4, 1, 0, 0, 0)).toBe(0.4);
    expect(integrateAwareness(AWARENESS, 0.4, 0, 0, -1, 100)).toBe(0.4);
  });
});

describe('awarenessLevel', () => {
  it('rises through the thresholds at once', () => {
    expect(awarenessLevel(AWARENESS, 0.29, 0)).toBe(0);
    expect(awarenessLevel(AWARENESS, 0.3, 0)).toBe(1);
    expect(awarenessLevel(AWARENESS, 0.75, 0)).toBe(2);
    expect(awarenessLevel(AWARENESS, 0.8, 1)).toBe(2);
  });

  it('drops a level only below threshold × 0.8 (hysteresis)', () => {
    expect(AWARENESS_HYSTERESIS).toBe(0.8);
    // Alerted holds down to 0.6 (0.75 × 0.8).
    expect(awarenessLevel(AWARENESS, 0.7, 2)).toBe(2);
    expect(awarenessLevel(AWARENESS, 0.61, 2)).toBe(2);
    expect(awarenessLevel(AWARENESS, 0.59, 2)).toBe(1);
    // Suspicious holds down to 0.24 (0.3 × 0.8).
    expect(awarenessLevel(AWARENESS, 0.25, 1)).toBe(1);
    expect(awarenessLevel(AWARENESS, 0.23, 1)).toBe(0);
    // A fall from alerted straight through both drops to calm.
    expect(awarenessLevel(AWARENESS, 0.1, 2)).toBe(0);
    expect(awarenessLevel(AWARENESS, 0.25, 2)).toBe(1);
  });

  it('does not rise into a level from below its threshold', () => {
    expect(awarenessLevel(AWARENESS, 0.65, 1)).toBe(1);
    expect(awarenessLevel(AWARENESS, 0.25, 0)).toBe(0);
  });
});

describe('lightExposure', () => {
  const none: { distanceM: number; rangeM: number; intensity01: number }[] = [];

  it('is 1 with the torch on, whatever else', () => {
    expect(lightExposure({ torchOn: true, lamps: none, ambient01: 0 })).toBe(1);
  });

  it('is the ambient term alone in the dark (moonlight, a lightning flash)', () => {
    expect(lightExposure({ torchOn: false, lamps: none, ambient01: 0 })).toBe(0);
    expect(lightExposure({ torchOn: false, lamps: none, ambient01: 0.15 })).toBeCloseTo(0.15, 6);
    expect(lightExposure({ torchOn: false, lamps: none, ambient01: 3 })).toBe(1);
  });

  it('is full under a lamp and fades smoothly to nothing at its range', () => {
    const lamp = (distanceM: number) =>
      lightExposure({
        torchOn: false,
        lamps: [{ distanceM, rangeM: 10, intensity01: 1 }],
        ambient01: 0,
      });
    expect(lamp(0)).toBe(1);
    expect(lamp(5)).toBeCloseTo(0.5625, 6);
    expect(lamp(10)).toBe(0);
    expect(lamp(12)).toBe(0);
    expect(lamp(2)).toBeGreaterThan(lamp(4));
  });

  it('combines lights as 1 − Π(1 − c) and scales each by its intensity', () => {
    const half = { distanceM: 0, rangeM: 10, intensity01: 0.5 };
    expect(lightExposure({ torchOn: false, lamps: [half, half], ambient01: 0 })).toBeCloseTo(
      0.75,
      6,
    );
    expect(lightExposure({ torchOn: false, lamps: [half], ambient01: 0.5 })).toBeCloseTo(0.75, 6);
  });

  it('ignores lights without a range', () => {
    expect(
      lightExposure({
        torchOn: false,
        lamps: [{ distanceM: 0, rangeM: 0, intensity01: 1 }],
        ambient01: 0,
      }),
    ).toBe(0);
  });
});
