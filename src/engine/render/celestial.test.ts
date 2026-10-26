import { describe, expect, it } from 'vitest';
import type { CelestialSettings, Direction } from './celestial';
import {
  celestialPole,
  elevationDeg,
  moonDirection,
  moonIllumination,
  sunDeclination,
  sunDirection,
} from './celestial';

// Kumaon, early August, solar noon at 12:00.
const S: CelestialSettings = { latitudeDeg: 30, dayOfYear0: 213, solarNoonMin: 720 };
const d = (): Direction => ({ x: 0, y: 0, z: 0 });
const len = (v: Direction): number => Math.hypot(v.x, v.y, v.z);

/** The minute (to 1 min) on game day 0 when the sun crosses the horizon going `up` or down. */
function horizonCrossing(up: boolean): number {
  const v = d();
  let prev = elevationDeg(sunDirection(0, S, v));
  for (let m = 1; m < 1440; m++) {
    const e = elevationDeg(sunDirection(m, S, v));
    if (up ? prev < 0 && e >= 0 : prev >= 0 && e < 0) return m;
    prev = e;
  }
  return -1;
}

describe('celestial', () => {
  it('tilts the sun north in summer and south in winter', () => {
    expect(sunDeclination(172) * (180 / Math.PI)).toBeCloseTo(23.44, 0);
    expect(sunDeclination(355) * (180 / Math.PI)).toBeCloseTo(-23.44, 0);
  });

  it('puts the noon sun high in the south, rising east and setting west', () => {
    const noon = sunDirection(720, S, d());
    expect(len(noon)).toBeCloseTo(1, 9);
    // 90 − (30 − 17.9) ≈ 77.9°, a little south of the zenith.
    expect(elevationDeg(noon)).toBeCloseTo(77.9, 0);
    expect(noon.z).toBeLessThan(0);
    expect(Math.abs(noon.x)).toBeLessThan(1e-9);
    expect(sunDirection(8 * 60, S, d()).x).toBeGreaterThan(0.5); // morning: east
    expect(sunDirection(16 * 60, S, d()).x).toBeLessThan(-0.5); // afternoon: west
    expect(elevationDeg(sunDirection(0, S, d()))).toBeLessThan(-30); // midnight: well below
  });

  it('gives a long summer day: sunrise ~05:14, sunset ~18:46 at solar noon 12:00', () => {
    expect(horizonCrossing(true)).toBeGreaterThan(5 * 60 + 5);
    expect(horizonCrossing(true)).toBeLessThan(5 * 60 + 25);
    expect(horizonCrossing(false)).toBeGreaterThan(18 * 60 + 35);
    expect(horizonCrossing(false)).toBeLessThan(18 * 60 + 55);
  });

  it('keeps the new moon with the sun and the full moon opposite it', () => {
    const sun = sunDirection(0, S, d());
    const newMoon = moonDirection(0, 0, S, d());
    expect(newMoon.x).toBeCloseTo(sun.x, 9);
    expect(newMoon.y).toBeCloseTo(sun.y, 9);
    const full = moonDirection(0, 0.5, S, d());
    // Full moon at midnight: high in the south (low-ish: declination flipped to −δ).
    expect(elevationDeg(full)).toBeCloseTo(90 - 30 - 17.9, 0);
    expect(full.z).toBeLessThan(0);
  });

  it('has a waxing gibbous moon up in the evening, highest about 21:36', () => {
    let best = -1;
    let bestElevation = -90;
    for (let m = 0; m < 1440; m++) {
      const e = elevationDeg(moonDirection(m, 0.4, S, d()));
      if (e > bestElevation) {
        bestElevation = e;
        best = m;
      }
    }
    expect(best).toBeGreaterThan(21 * 60 + 20);
    expect(best).toBeLessThan(21 * 60 + 50);
    expect(elevationDeg(moonDirection(20 * 60, 0.4, S, d()))).toBeGreaterThan(30);
  });

  it('lights the moon by phase', () => {
    expect(moonIllumination(0)).toBeCloseTo(0, 9);
    expect(moonIllumination(0.25)).toBeCloseTo(0.5, 9);
    expect(moonIllumination(0.5)).toBeCloseTo(1, 9);
    expect(moonIllumination(0.4)).toBeGreaterThan(0.9);
  });

  it('raises the celestial pole by the latitude in the north', () => {
    const pole = celestialPole(30, d());
    expect(elevationDeg(pole)).toBeCloseTo(30, 9);
    expect(pole.z).toBeGreaterThan(0);
  });
});
