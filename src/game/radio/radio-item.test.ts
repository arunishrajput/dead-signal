import { RADIO_ITEM_TUNING as T } from '@content/tuning/radio-item';
import { describe, expect, it } from 'vitest';
import type { RadioItemInput } from './radio-item';
import { createRadioItemState, stepRadioItem, wakeForSignal } from './radio-item';

const IDLE: RadioItemInput = {
  carried: true,
  radioPressed: false,
  radioHeld: false,
  radioReleased: false,
  notches: 0,
  sweep: 0,
  antennaHeld: false,
  coverEarsHeld: false,
};
const DT = 1 / 60;

/** Holds the radio action for `seconds`, then lets go. */
function press(s: ReturnType<typeof createRadioItemState>, seconds: number) {
  const changes = [stepRadioItem(s, { ...IDLE, radioPressed: true, radioHeld: true }, DT, T)];
  for (let t = DT; t < seconds; t += DT) {
    changes.push(stepRadioItem(s, { ...IDLE, radioHeld: true }, DT, T));
  }
  changes.push(stepRadioItem(s, { ...IDLE, radioReleased: true }, DT, T));
  return changes.map((c) => c.power).filter((p) => p !== null);
}

describe('radio item (GDD §7.3)', () => {
  it('a tap raises and lowers the set; a hold switches it on and off', () => {
    const s = createRadioItemState(T);
    expect(press(s, 0.1)).toEqual([]);
    expect(s).toMatchObject({ raised: true, on: false });
    expect(press(s, T.powerHoldS + 0.1)).toEqual(['on']);
    expect(s).toMatchObject({ raised: true, on: true });
    expect(press(s, 0.1)).toEqual([]);
    expect(s.raised).toBe(false);
    // A long hold toggles once.
    expect(press(s, T.powerHoldS * 3)).toEqual(['off']);
    expect(s.on).toBe(false);
  });

  it('tunes only while raised: wheel by channels, Q/E by sweep, in the band', () => {
    const s = createRadioItemState(T);
    stepRadioItem(s, { ...IDLE, notches: 2 }, DT, T);
    expect(s.freqKhz).toBe(T.band.startKhz);
    press(s, 0.1);
    stepRadioItem(s, { ...IDLE, notches: 2 }, DT, T);
    expect(s.freqKhz).toBe(T.band.startKhz + 2 * T.band.stepKhz);
    stepRadioItem(s, { ...IDLE, sweep: -1 }, 0.5, T);
    expect(s.freqKhz).toBeCloseTo(T.band.startKhz + 18 - T.sweepKhzPerS * 0.5, 6);
    stepRadioItem(s, { ...IDLE, notches: -1000 }, DT, T);
    expect(s.freqKhz).toBe(T.band.minKhz);
  });

  it('raises the antenna only with the set raised and on', () => {
    const s = createRadioItemState(T);
    stepRadioItem(s, { ...IDLE, antennaHeld: true }, DT, T);
    expect(s.antenna).toBe(false);
    press(s, 0.1);
    press(s, T.powerHoldS + 0.1);
    stepRadioItem(s, { ...IDLE, antennaHeld: true }, DT, T);
    expect(s.antenna).toBe(true);
  });

  it("drains its cell while on and dies at zero; a dead set won't switch on", () => {
    const s = createRadioItemState(T);
    press(s, T.powerHoldS + 0.1);
    expect(s.on).toBe(true);
    s.charge = 0.001;
    const change = stepRadioItem(s, IDLE, T.cellS * 0.01, T);
    expect(change.power).toBe('dead');
    expect(s).toMatchObject({ on: false, charge: 0 });
    expect(press(s, T.powerHoldS + 0.1)).toEqual([]);
    expect(s.on).toBe(false);
  });

  it('is off and lowered when not carried; ears follow V regardless', () => {
    const s = createRadioItemState(T);
    press(s, 0.1);
    press(s, T.powerHoldS + 0.1);
    const change = stepRadioItem(s, { ...IDLE, carried: false, coverEarsHeld: true }, DT, T);
    expect(change.power).toBe('off');
    expect(s).toMatchObject({ on: false, raised: false, earsCovered: true });
  });

  it('the Signal wakes a flat set: on, tuned, enough charge for the riddle (P18.6)', () => {
    const s = createRadioItemState(T);
    s.charge = 0;
    s.on = false;
    wakeForSignal(s, 1008, 0.25);
    expect(s).toMatchObject({ on: true, freqKhz: 1008, charge: 0.25 });
    // It stays on through a riddle's minutes, and a full set keeps its charge.
    for (let i = 0; i < 60 * 60 * 3; i++) stepRadioItem(s, IDLE, DT, T);
    expect(s.on).toBe(true);
    const full = createRadioItemState(T);
    full.charge = 1;
    wakeForSignal(full, 1008, 0.25);
    expect(full.charge).toBe(1);
  });
});
