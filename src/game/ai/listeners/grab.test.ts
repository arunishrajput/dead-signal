import { LISTENERS_TUNING } from '@content/tuning/listeners';
import { describe, expect, it } from 'vitest';
import type { ShuntSpot } from './grab';
import { chooseShunt } from './grab';
import { fanSpots } from './listeners-debug';

const G = LISTENERS_TUNING.grab;

/** A probe over flat, dark, open ground, with overrides by spot. */
function probe(over: (x: number, z: number, out: ShuntSpot) => void = () => {}) {
  return (x: number, z: number, out: ShuntSpot): ShuntSpot => {
    out.ok = true;
    out.y = 0;
    out.light = 0;
    over(x, z, out);
    return out;
  };
}

describe('chooseShunt', () => {
  it('throws the player 30 m straight back from their facing', () => {
    // Facing −z (yaw 0): straight back is +z.
    const s = chooseShunt(0, 0, 0, 0, G, probe());
    expect(s.x).toBeCloseTo(0, 5);
    expect(s.z).toBeCloseTo(G.shuntM, 5);
    expect(s.bearingDeg).toBe(0);
    expect(s.dark).toBe(true);
    // Facing +x (yaw −90°): straight back is −x.
    const t = chooseShunt(10, 0, 5, -Math.PI / 2, G, probe());
    expect(t.x).toBeCloseTo(10 - G.shuntM, 5);
    expect(t.z).toBeCloseTo(5, 5);
  });

  it('prefers darkness: a lamp straight behind turns the shunt aside', () => {
    const s = chooseShunt(
      0,
      0,
      0,
      0,
      G,
      probe((x, _z, out) => {
        if (Math.abs(x) < 5) out.light = 0.5;
      }),
    );
    expect(Math.abs(s.bearingDeg ?? 0)).toBeGreaterThan(0);
    expect(s.dark).toBe(true);
    expect(Math.hypot(s.x, s.z)).toBeCloseTo(G.shuntM, 5);
  });

  it('takes the darkest when nowhere is dark', () => {
    const s = chooseShunt(
      0,
      0,
      0,
      0,
      G,
      probe((x, _z, out) => {
        out.light = x > 5 ? 0.1 : 0.6;
      }),
    );
    expect(s.dark).toBe(false);
    expect(s.x).toBeGreaterThan(5);
  });

  it('skips spots that are unusable or a long drop away, and comes nearer if it must', () => {
    const s = chooseShunt(
      0,
      0,
      0,
      0,
      G,
      probe((x, z, out) => {
        const d = Math.hypot(x, z);
        if (d > G.shuntM - 1) out.ok = false;
      }),
    );
    expect(Math.hypot(s.x, s.z)).toBeLessThan(G.shuntM);
    expect(Math.hypot(s.x, s.z)).toBeGreaterThan(10);
    const cliff = chooseShunt(
      0,
      0,
      0,
      0,
      G,
      probe((_x, z, out) => {
        out.y = z > 5 ? -20 : 0;
      }),
    );
    expect(cliff.z).toBeLessThanOrEqual(5);
  });

  it('leaves the player where they are when nowhere will do', () => {
    const s = chooseShunt(
      3,
      1,
      4,
      0,
      G,
      probe((_x, _z, out) => {
        out.ok = false;
      }),
    );
    expect(s).toEqual({ x: 3, y: 1, z: 4, bearingDeg: null, dark: false });
  });
});

describe('fanSpots', () => {
  it('fills arcs before the player, nearest first, within the spread', () => {
    const spots = fanSpots(500, 0, 0, 0);
    expect(spots.length).toBe(1000);
    for (let k = 0; k < 500; k++) {
      const x = spots[k * 2] ?? 0;
      const z = spots[k * 2 + 1] ?? 0;
      // Before a player facing −z, within ±30° (and a hair).
      expect(z).toBeLessThan(0);
      expect(Math.abs(Math.atan2(x, -z))).toBeLessThanOrEqual((30.01 * Math.PI) / 180);
    }
    expect(Math.hypot(spots[0] ?? 0, spots[1] ?? 0)).toBeCloseTo(4, 4);
  });

  it('can stand them behind instead', () => {
    const spots = fanSpots(1, 0, 0, 0, { behind: true, fromM: 3 });
    expect(spots[0]).toBeCloseTo(0, 5);
    expect(spots[1]).toBeCloseTo(3, 5);
  });
});
