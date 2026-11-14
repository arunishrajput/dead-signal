import { STATIONS } from '@content/radio/stations';
import { RADIO_ITEM_TUNING as T } from '@content/tuning/radio-item';
import { describe, expect, it } from 'vitest';
import type { PlacedStation } from './radio-signal';
import { proximityStatic, stationStrength, tuneDial, tunedStation } from './radio-signal';

const STATION: PlacedStation = {
  id: 'station:x',
  freqKhz: 1008,
  at: { x: 0, z: -100 },
  clearM: 50,
  rangeM: 500,
  antennaOnly: false,
};
// Facing −z: toward the station.
const FACING = { x: 0, z: 0, yawRad: 0 };
const AWAY = { x: 0, z: 0, yawRad: Math.PI };

describe('station strength (GDD §7.3)', () => {
  it('is full within clearM and gone at rangeM', () => {
    const near = { x: 0, z: -80, yawRad: 0 };
    expect(stationStrength(STATION, near, true, T)).toBeCloseTo(1, 6);
    const far = { x: 0, z: 400, yawRad: Math.PI };
    expect(stationStrength(STATION, far, true, T)).toBe(0);
  });

  it('falls off smoothly and monotonically with distance', () => {
    let last = 2;
    for (let z = 0; z <= 400; z += 25) {
      const s = stationStrength(STATION, { x: 0, z, yawRad: 0 }, true, T);
      expect(s).toBeLessThanOrEqual(last);
      last = s;
    }
  });

  it('with the antenna raised, peaks facing the source (direction-finding)', () => {
    const facing = stationStrength(STATION, FACING, true, T);
    const side = stationStrength(STATION, { ...FACING, yawRad: Math.PI / 2 }, true, T);
    const away = stationStrength(STATION, AWAY, true, T);
    expect(facing).toBeGreaterThan(side);
    expect(side).toBeGreaterThan(away);
    // Facing away keeps the floor's share of the reach.
    const reach = stationStrength(STATION, FACING, true, { ...T, antennaFloor: 1 });
    expect(away).toBeCloseTo(reach * T.antennaFloor, 6);
  });

  it('without the antenna: a share, whatever the heading; antenna-only stations are silent', () => {
    const a = stationStrength(STATION, FACING, false, T);
    const b = stationStrength(STATION, AWAY, false, T);
    expect(a).toBeCloseTo(b, 9);
    expect(a).toBeLessThan(stationStrength(STATION, FACING, true, T));
    expect(stationStrength({ ...STATION, antennaOnly: true }, FACING, false, T)).toBe(0);
  });

  it('is the same everywhere for a station without a place', () => {
    const everywhere = { ...STATION, at: null };
    expect(stationStrength(everywhere, FACING, false, T)).toBe(T.withoutAntenna);
    expect(stationStrength(everywhere, AWAY, true, T)).toBe(1);
  });
});

describe('the dial', () => {
  const stations = [STATION, { ...STATION, id: 'station:y', freqKhz: 1179 }];

  it('finds the nearest station within the lost band, with its detune', () => {
    expect(tunedStation(1010, stations, 6)).toEqual({ station: STATION, detuneKhz: 2 });
    expect(tunedStation(1176, stations, 6)?.station.id).toBe('station:y');
    expect(tunedStation(1100, stations, 6)).toBeNull();
  });

  it('stays in the band', () => {
    expect(tuneDial(1600, 9, T.band)).toBe(T.band.maxKhz);
    expect(tuneDial(535, -9, T.band)).toBe(T.band.minKhz);
    expect(tuneDial(999, 9, T.band)).toBe(1008);
  });

  it('reaches the test station from the start in whole steps', () => {
    const test = STATIONS.find((s) => s.id === 'station:test-bazaar');
    if (!test) throw new Error('no test station');
    expect((test.freqKhz - T.band.startKhz) % T.band.stepKhz).toBe(0);
  });
});

describe('static as a warning', () => {
  it('swells toward the nearest source inside its range, none outside', () => {
    const me = { x: 0, z: 0 };
    expect(proximityStatic([], me, 40, 2)).toBe(0);
    expect(proximityStatic([{ x: 50, z: 0 }], me, 40, 2)).toBe(0);
    const near = proximityStatic([{ x: 10, z: 0 }], me, 40, 2);
    const nearer = proximityStatic(
      [
        { x: 50, z: 0 },
        { x: 4, z: 0 },
      ],
      me,
      40,
      2,
    );
    expect(near).toBeCloseTo(0.5625, 6);
    expect(nearer).toBeGreaterThan(near);
  });
});

describe('stations on the air (P15.6)', () => {
  it('leaves out stations off the air', () => {
    const a = { id: 'a', freqKhz: 1000, at: null, clearM: 1, rangeM: 2, antennaOnly: false };
    const b = { id: 'b', freqKhz: 1009, at: null, clearM: 1, rangeM: 2, antennaOnly: false };
    expect(tunedStation(1001, [a, b], 9)?.station.id).toBe('a');
    expect(tunedStation(1001, [a, b], 9, (s) => s.id !== 'a')?.station.id).toBe('b');
    expect(tunedStation(1001, [a], 9, () => false)).toBeNull();
  });
});
