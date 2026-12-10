import { FLASHLIGHT_TUNING as T } from '@content/tuning/flashlight';
import { describe, expect, it } from 'vitest';
import type { Flashlight } from './flashlight';
import {
  adaptationScale,
  beamLevel,
  createFlashlight,
  dropFlashlight,
  isLow,
  meteredLux,
  pressFlashlight,
  tickFlashlight,
} from './flashlight';

const DT = 1 / 60;

function run(f: Flashlight, seconds: number): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) tickFlashlight(f, DT, T);
}

/** Share of `seconds` (sampled at 240 Hz from `fromS`) the beam spends below half its dim level. */
function dropoutShare(f: Flashlight, fromS: number, seconds: number, gentle = false): number {
  let low = 0;
  const samples = seconds * 240;
  const full = beamLevel({ ...f, charge: f.charge }, -1, T, gentle);
  for (let i = 0; i < samples; i++) {
    if (beamLevel(f, fromS + i / 240, T, gentle) < full * 0.9) low++;
  }
  return low / samples;
}

describe('flashlight battery', () => {
  it('lasts 6 minutes on a cell, 2 focused, and keeps its charge when off', () => {
    const f = createFlashlight(T);
    pressFlashlight(f, 0, T);
    run(f, 359);
    expect(f.charge).toBeGreaterThan(0);
    run(f, 2);
    expect(f.charge).toBe(0);

    const focused = createFlashlight(T);
    pressFlashlight(focused, 0, T);
    focused.focused = true;
    run(focused, 121);
    expect(focused.charge).toBe(0);

    const off = createFlashlight(T);
    run(off, 60);
    expect(off.charge).toBe(1);
  });

  it('gives no light when off or dead', () => {
    const f = createFlashlight(T);
    expect(beamLevel(f, 1, T, false)).toBe(0);
    pressFlashlight(f, 0, T);
    expect(beamLevel(f, 1, T, false)).toBe(1);
    f.charge = 0;
    expect(beamLevel(f, 1, T, false)).toBe(0);
  });
});

describe('flashlight flicker', () => {
  it('never flickers at or above 15%', () => {
    const f = createFlashlight(T);
    pressFlashlight(f, 0, T);
    f.charge = 0.15;
    for (let t = 0; t < 30; t += 0.01) expect(beamLevel(f, t, T, false)).toBe(1);
  });

  it('dims and drops out below 15%, more the emptier the cell', () => {
    const f = createFlashlight(T);
    pressFlashlight(f, 0, T);
    f.charge = 0.14;
    const nearlyFull = dropoutShare(f, 0, 60);
    f.charge = 0.02;
    const nearlyEmpty = dropoutShare(f, 0, 60);
    expect(nearlyFull).toBeGreaterThan(0.01);
    expect(nearlyFull).toBeLessThan(0.1);
    expect(nearlyEmpty).toBeGreaterThan(nearlyFull * 3);
    expect(beamLevel(f, -1, T, false)).toBeLessThan(0.7);
  });

  it('is the same at any frame rate (a function of time)', () => {
    const f = createFlashlight(T);
    pressFlashlight(f, 0, T);
    f.charge = 0.05;
    expect(beamLevel(f, 12.3456, T, false)).toBe(beamLevel({ ...f }, 12.3456, T, false));
  });

  it('keeps photosensitivity-mode flicker slow and shallow', () => {
    const f = createFlashlight(T);
    pressFlashlight(f, 0, T);
    f.charge = 0.01;
    let changes = 0;
    let min = 1;
    let last = beamLevel(f, 0, T, true);
    for (let i = 1; i < 60 * 240; i++) {
      const level = beamLevel(f, i / 240, T, true);
      if (level !== last) changes++;
      min = Math.min(min, level);
      last = level;
    }
    // At most 3 changes a second (1.5 flashes), and never below 60% of the dimmed beam.
    expect(changes / 60).toBeLessThanOrEqual(T.gentleFlicker.rateHz);
    expect(min).toBeGreaterThanOrEqual(
      beamLevel(f, -1, T, true) * T.gentleFlicker.dropoutLevel - 1e-9,
    );
  });
});

describe('flashlight shake', () => {
  const low = (): Flashlight => {
    const f = createFlashlight(T);
    pressFlashlight(f, -10, T);
    f.charge = 0.1;
    return f;
  };

  it('restores 6 s of full beam on three quick presses of a low cell, then flickers again', () => {
    const f = low();
    expect(isLow(f, T)).toBe(true);
    expect(pressFlashlight(f, 0, T)).toBe('toggled');
    expect(pressFlashlight(f, 0.3, T)).toBe('toggled');
    expect(pressFlashlight(f, 0.6, T)).toBe('shaken');
    expect(f.on).toBe(true);
    for (let t = 0.6; t < 6.5; t += 0.05) {
      expect(beamLevel(f, t, T, false)).toBe(1);
      tickFlashlight(f, 0.05, T);
    }
    run(f, 0.2);
    expect(f.boostS).toBe(0);
    expect(dropoutShare(f, 100, 30)).toBeGreaterThan(0);
  });

  it('works once per 30 s, and not on a healthy or dead cell', () => {
    const f = low();
    pressFlashlight(f, 0, T);
    pressFlashlight(f, 0.2, T);
    expect(pressFlashlight(f, 0.4, T)).toBe('shaken');
    run(f, 10);
    for (const t of [10.5, 10.7]) pressFlashlight(f, t, T);
    expect(pressFlashlight(f, 10.9, T)).toBe('toggled');
    run(f, 21);
    for (const t of [40, 40.2]) pressFlashlight(f, t, T);
    expect(pressFlashlight(f, 40.4, T)).toBe('shaken');

    const healthy = createFlashlight(T);
    for (const t of [0, 0.2]) pressFlashlight(healthy, t, T);
    expect(pressFlashlight(healthy, 0.4, T)).toBe('toggled');

    const dead = low();
    dead.charge = 0;
    for (const t of [0, 0.2]) pressFlashlight(dead, t, T);
    expect(pressFlashlight(dead, 0.4, T)).toBe('toggled');
  });

  it('ignores the rest of a mashing burst, so the light stays on', () => {
    const f = low();
    for (const t of [0, 0.15, 0.3]) pressFlashlight(f, t, T);
    expect(f.on).toBe(true);
    expect(f.boostS).toBeGreaterThan(0);
    for (const t of [0.45, 0.6, 0.75, 1.2]) expect(pressFlashlight(f, t, T)).toBe('ignored');
    expect(f.on).toBe(true);
    // A deliberate press after the burst works again.
    expect(pressFlashlight(f, 1.5, T)).toBe('toggled');
    expect(f.on).toBe(false);
  });

  it('needs the presses close together', () => {
    const f = low();
    pressFlashlight(f, 0, T);
    pressFlashlight(f, 0.6, T);
    expect(pressFlashlight(f, 1.2, T)).toBe('toggled');
  });
});

describe('flashlight drop (panic, GDD §7.8)', () => {
  it('flickers out over the drop time, then goes off once', () => {
    const f = createFlashlight(T);
    expect(dropFlashlight(f, T)).toBe(false);
    f.on = true;
    expect(dropFlashlight(f, T)).toBe(true);
    expect(dropFlashlight(f, T)).toBe(false);
    const levels = new Set<number>();
    let offAt = -1;
    for (let i = 0; i < 60; i++) {
      levels.add(beamLevel(f, i * 0.02, T, false));
      if (tickFlashlight(f, 0.02, T)) {
        expect(offAt).toBe(-1);
        offAt = i;
      }
    }
    expect(levels.size).toBeGreaterThan(2);
    expect(offAt).toBe(Math.round(T.drop.flickerS / 0.02) - 1);
    expect(f.on).toBe(false);
    expect(beamLevel(f, 2, T, false)).toBe(0);
  });
});

describe('flashlight adaptation (P18.7)', () => {
  const A = T.adapt;
  const weights = [
    A.centreWeight,
    ...new Array<number>(A.ringRays).fill((1 - A.centreWeight) / A.ringRays),
  ];
  const all = (d: number): number[] => new Array<number>(weights.length).fill(d);

  it('meters the inverse-square illuminance of a wall that fills the beam', () => {
    expect(meteredLux(220, all(2), weights, A.minDistM)).toBeCloseTo(55, 6);
    expect(meteredLux(0, all(2), weights, A.minDistM)).toBe(0);
    // A hand against the wall counts as `minDistM` away, not as infinitely bright.
    expect(meteredLux(220, all(0), weights, A.minDistM)).toBeCloseTo(220 / A.minDistM ** 2, 6);
  });

  it('is a log-average: a post near one ring ray barely moves it', () => {
    const open = meteredLux(220, all(T.rangeM), weights, A.minDistM);
    const post = meteredLux(220, [T.rangeM, 1, T.rangeM, T.rangeM, T.rangeM], weights, A.minDistM);
    expect(adaptationScale(open, A)).toBe(1);
    expect(adaptationScale(post, A)).toBe(1);
  });

  it('leaves the beam alone on the road ahead and far walls', () => {
    // Beam level, the ground under the lower ring ray at ~9.5 m, the rest open.
    expect(adaptationScale(meteredLux(220, [22, 22, 9.5, 22, 22], weights, A.minDistM), A)).toBe(1);
    // A wall 6 m off.
    expect(adaptationScale(meteredLux(220, all(6), weights, A.minDistM), A)).toBe(1);
  });

  it("holds a near wall below AgX's white for pale plaster", () => {
    const exposure = 1.6;
    const plaster = 0.7;
    // Scene-linear luminance at the beam's centre (Lambert: albedo / π × illuminance).
    const luminance = (d: number): number => {
      const lux = meteredLux(T.intensityCd, all(d), weights, A.minDistM);
      return (plaster / Math.PI) * lux * adaptationScale(lux, A) * exposure;
    };
    for (const d of [0.6, 1, 1.8, 2.5]) expect(luminance(d)).toBeLessThan(6);
    // Unadapted at 1.8 m it was ~24: past the shoulder.
    expect((plaster / Math.PI) * (T.intensityCd / 1.8 ** 2) * exposure).toBeGreaterThan(20);
    // Nearer still reads brighter: the adaptation compresses, it doesn't invert.
    expect(luminance(1)).toBeGreaterThan(luminance(2.5));
  });
});
