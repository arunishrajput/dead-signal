import { FLASHLIGHT_TUNING as T } from '@content/tuning/flashlight';
import { describe, expect, it } from 'vitest';
import type { Flashlight } from './flashlight';
import {
  beamLevel,
  createFlashlight,
  dropFlashlight,
  isLow,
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
