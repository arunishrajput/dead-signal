import { ATMOSPHERE_KEYS } from '@content/tuning/atmosphere';
import { CALENDAR } from '@content/world/calendar';
import { parseHhmm } from '@engine/core/clock';
import { describe, expect, it } from 'vitest';
import { createAtmosphere, moonPhaseAt } from './atmosphere';
import { nightTime } from './time';

const t = (night: number, hhmm: string): number => nightTime(night, parseHhmm(hhmm));
const sum = (v: { x: number; y: number; z: number }): number => v.x + v.y + v.z;

describe('atmosphere', () => {
  it('has keys in ascending sun elevation covering -90..90', () => {
    const e = ATMOSPHERE_KEYS.map((k) => k.elevDeg);
    expect(e[0]).toBe(-90);
    expect(e.at(-1)).toBe(90);
    for (let i = 1; i < e.length; i++) expect(e[i]).toBeGreaterThan(e[i - 1] as number);
  });

  it('keeps each night on its phase from dusk to dawn and moves on during the day', () => {
    expect(moonPhaseAt(t(3, '18:30'))).toBe(CALENDAR.moonPhases[3]);
    expect(moonPhaseAt(t(3, '23:00'))).toBe(CALENDAR.moonPhases[3]);
    expect(moonPhaseAt(t(3, '05:29'))).toBe(CALENDAR.moonPhases[3]);
    expect(moonPhaseAt(t(4, '18:30'))).toBe(CALENDAR.moonPhases[4]);
    // Between Night 3 (0.4) and Night 4 (0 = 1), the phase moves forward through full.
    const midday = moonPhaseAt(t(3, '12:00'));
    expect(midday).toBeGreaterThan(0.6);
    expect(midday).toBeLessThan(0.8);
    // Before the Prologue and after the last night: clamped.
    expect(moonPhaseAt(0)).toBe(CALENDAR.moonPhases[0]);
    expect(moonPhaseAt(t(40, '20:00'))).toBe(CALENDAR.moonPhases.at(-1));
  });

  it('lights noon by the sun, a gibbous night by the moon and a new-moon night by nothing', () => {
    const a = createAtmosphere();
    a.update(t(3, '12:00'));
    expect(a.state.keyIsSun).toBe(true);
    expect(a.state.sunElevationDeg).toBeGreaterThan(60);
    expect(sum(a.state.keyLight)).toBeGreaterThan(5);
    expect(a.state.day).toBeGreaterThan(0);
    expect(a.state.stars).toBe(0);

    a.update(t(3, '21:30')); // Night 3: waxing gibbous, near its highest
    expect(a.state.keyIsSun).toBe(false);
    expect(a.state.moonIllumination).toBeGreaterThan(0.9);
    expect(a.state.moonElevationDeg).toBeGreaterThan(30);
    expect(sum(a.state.keyLight)).toBeGreaterThan(0.3);
    expect(a.state.stars).toBe(1);
    expect(a.state.day).toBe(0);
    const gibbousSky = sum(a.state.zenith);

    a.update(t(4, '21:30')); // Night 4: Shravan Amavasya
    expect(a.state.moonIllumination).toBe(0);
    expect(sum(a.state.keyLight)).toBe(0);
    expect(sum(a.state.zenith)).toBeLessThan(gibbousSky);
  });

  it('hands the key light from sun to moon in twilight without a lit jump', () => {
    const a = createAtmosphere();
    let lastSun = true;
    for (let m = parseHhmm('18:00'); m < parseHhmm('20:30'); m += 0.5) {
      a.update(t(3, '00:00') - 1440 + m);
      if (a.state.keyIsSun !== lastSun) {
        // At the hand-over both bodies give (almost) no light.
        expect(sum(a.state.sunLight)).toBeLessThan(0.02);
        expect(sum(a.state.moonLight)).toBeLessThan(0.02);
        lastSun = a.state.keyIsSun;
      }
    }
    expect(lastSun).toBe(false);
  });

  it('changes light continuously through dusk (under 0.5% per 0.1 s of real time)', () => {
    const a = createAtmosphere();
    let prev: number | null = null;
    // 0.05 game minutes = 0.1 real s at 30x.
    for (let m = parseHhmm('18:00'); m < parseHhmm('20:00'); m += 0.05) {
      a.update(t(1, '00:00') - 1440 + m);
      const hemi = sum(a.state.hemiSky);
      if (prev !== null) expect(Math.abs(hemi - prev) / Math.max(prev, 1e-3)).toBeLessThan(0.005);
      prev = hemi;
    }
  });
});
