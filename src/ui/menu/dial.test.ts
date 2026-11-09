import { describe, expect, it } from 'vitest';
import {
  angleBetween,
  DIAL_MARGIN,
  GLIDE_MS,
  glideMs,
  initialStation,
  knobDeg,
  nearestStation,
  needleFraction,
  stationFractions,
  stepStation,
  takeSteps,
  wheelPx,
} from './dial';

describe('stationFractions', () => {
  it('spreads the stations evenly between the margins', () => {
    const f = stationFractions(5);
    expect(f).toHaveLength(5);
    expect(f[0]).toBeCloseTo(DIAL_MARGIN);
    expect(f[4]).toBeCloseTo(1 - DIAL_MARGIN);
    for (let i = 1; i < f.length; i++) {
      expect((f[i] ?? 0) - (f[i - 1] ?? 0)).toBeCloseTo((1 - 2 * DIAL_MARGIN) / 4);
    }
  });

  it('puts a lone station in the middle and returns nothing for none', () => {
    expect(stationFractions(1)).toEqual([0.5]);
    expect(stationFractions(0)).toEqual([]);
  });
});

describe('needleFraction', () => {
  it('sits on the station it is tuned to', () => {
    const f = stationFractions(5);
    for (let i = 0; i < 5; i++) expect(needleFraction(i, 5)).toBeCloseTo(f[i] ?? -1);
  });

  it('clamps to the dial', () => {
    expect(needleFraction(-3, 5)).toBeCloseTo(DIAL_MARGIN);
    expect(needleFraction(9, 5)).toBeCloseTo(1 - DIAL_MARGIN);
  });
});

describe('stepStation', () => {
  it('stops at the ends like a real dial', () => {
    expect(stepStation(0, -1, 5, 'stop')).toBe(0);
    expect(stepStation(4, 1, 5, 'stop')).toBe(4);
    expect(stepStation(2, 1, 5, 'stop')).toBe(3);
    expect(stepStation(1, -7, 5, 'stop')).toBe(0);
  });

  it('wraps round when asked', () => {
    expect(stepStation(0, -1, 5, 'wrap')).toBe(4);
    expect(stepStation(4, 1, 5, 'wrap')).toBe(0);
    expect(stepStation(3, 7, 5, 'wrap')).toBe(0);
  });
});

describe('nearestStation', () => {
  it('finds the station under a click on the scale', () => {
    const f = stationFractions(5);
    for (let i = 0; i < 5; i++) expect(nearestStation(f[i] ?? 0, 5)).toBe(i);
    expect(nearestStation(0, 5)).toBe(0);
    expect(nearestStation(1, 5)).toBe(4);
    // Just short of halfway between stations 1 and 2.
    expect(nearestStation(((f[1] ?? 0) + (f[2] ?? 0)) / 2 - 0.01, 5)).toBe(1);
  });
});

describe('initialStation', () => {
  const stations = [{ id: 'continue', disabled: true }, { id: 'new' }, { id: 'credits' }] as const;

  it('starts on the station asked for, even a disabled one', () => {
    expect(initialStation(stations, 'credits')).toBe(2);
    expect(initialStation(stations, 'continue')).toBe(0);
  });

  it('falls back to the first enabled station', () => {
    expect(initialStation(stations)).toBe(1);
    expect(initialStation(stations, 'nope')).toBe(1);
    expect(initialStation([{ id: 'a', disabled: true }])).toBe(0);
  });
});

describe('the knob and the glide', () => {
  it('turns the knob a fixed step per station, centred on the middle one', () => {
    expect(knobDeg(2, 5)).toBe(0);
    expect(knobDeg(4, 5) - knobDeg(3, 5)).toBeGreaterThan(0);
    expect(knobDeg(0, 5)).toBe(-knobDeg(4, 5));
  });

  it('glides longer across more stations, up to a cap', () => {
    expect(glideMs(1, 2)).toBe(GLIDE_MS.base + GLIDE_MS.perStation);
    expect(glideMs(0, 3)).toBeGreaterThan(glideMs(0, 1));
    expect(glideMs(0, 40)).toBe(GLIDE_MS.max);
  });
});

describe('takeSteps', () => {
  it('turns accumulated deltas into whole steps and keeps the remainder', () => {
    const acc = { value: 0 };
    expect(takeSteps(acc, 60, 100)).toBe(0);
    expect(takeSteps(acc, 60, 100)).toBe(1);
    expect(acc.value).toBeCloseTo(20);
    expect(takeSteps(acc, -240, 100)).toBe(-2);
    expect(acc.value).toBeCloseTo(-20);
  });
});

describe('wheelPx', () => {
  it('converts lines and pages to pixels', () => {
    expect(wheelPx(3, 0)).toBe(3);
    expect(wheelPx(3, 1)).toBe(120);
    expect(wheelPx(-1, 2)).toBe(-800);
  });
});

describe('angleBetween', () => {
  it('takes the short way round', () => {
    expect(angleBetween(0, 0.5)).toBeCloseTo(0.5);
    expect(angleBetween(3, -3)).toBeCloseTo(2 * Math.PI - 6);
    expect(angleBetween(-3, 3)).toBeCloseTo(6 - 2 * Math.PI);
    expect(angleBetween(1, 1 + 2 * Math.PI)).toBeCloseTo(0);
  });
});
