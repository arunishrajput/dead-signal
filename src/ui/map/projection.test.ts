import { describe, expect, it } from 'vitest';
import { boundsOf, facingOnSheetDeg, sheetProjection } from './projection';

const FRAME = { width: 1000, height: 800, marginU: 50 };

describe('boundsOf', () => {
  it('grows the points’ extent by the margin', () => {
    expect(
      boundsOf(
        [
          [-10, 5],
          [30, -20],
        ],
        5,
      ),
    ).toEqual({ minX: -15, maxX: 35, minZ: -25, maxZ: 10 });
  });

  it('falls back to a square round the origin with no points', () => {
    expect(boundsOf([], 10)).toEqual({ minX: -10, maxX: 10, minZ: -10, maxZ: 10 });
  });
});

describe('sheetProjection', () => {
  const bounds = { minX: -100, maxX: 100, minZ: -50, maxZ: 150 };
  const p = sheetProjection(bounds, FRAME);

  it('fits the bounds inside the margin at one scale, centred', () => {
    // 200 m across into 700 units of height (the tighter side).
    expect(p.scale).toBeCloseTo(3.5);
    expect(p.toSheet(0, 50)).toEqual([500, 400]);
    const [, top] = p.toSheet(0, 150);
    const [, bottom] = p.toSheet(0, -50);
    expect(top).toBeCloseTo(50);
    expect(bottom).toBeCloseTo(750);
  });

  it('puts north up and, mirrored as the player sees the world, east on the left', () => {
    const [eastX] = p.toSheet(100, 50);
    const [westX] = p.toSheet(-100, 50);
    expect(eastX).toBeLessThan(500);
    expect(westX).toBeGreaterThan(500);
    const [, northY] = p.toSheet(0, 140);
    expect(northY).toBeLessThan(400);
  });

  it('round-trips world ↔ sheet', () => {
    for (const [x, z] of [
      [-73, 12],
      [99, -48],
      [0, 0],
    ] as const) {
      const [sx, sy] = p.toSheet(x, z);
      const [wx, wz] = p.toWorld(sx, sy);
      expect(wx).toBeCloseTo(x);
      expect(wz).toBeCloseTo(z);
    }
  });
});

describe('facingOnSheetDeg', () => {
  // A mark drawn pointing up the sheet, turned clockwise by the result.
  const dir = (yawDeg: number): [number, number] => {
    const a = (facingOnSheetDeg(yawDeg) * Math.PI) / 180;
    // `+ 0` folds −0 into 0 for toEqual.
    return [Math.round(Math.sin(a) * 100) / 100 + 0, Math.round(-Math.cos(a) * 100) / 100 + 0];
  };

  it('points down the sheet (south) at yaw 0 and up (north) at 180', () => {
    expect(dir(0)).toEqual([0, 1]);
    expect(dir(180)).toEqual([0, -1]);
  });

  it('points west (the sheet’s right) at yaw 90: the player turned left from south', () => {
    expect(dir(90)).toEqual([1, 0]);
    expect(dir(-90)).toEqual([-1, 0]);
  });

  it('agrees with the projection: the mark points at what the player faces', () => {
    const p = sheetProjection({ minX: -100, maxX: 100, minZ: -100, maxZ: 100 }, FRAME);
    const yawDeg = 30;
    const yaw = (yawDeg * Math.PI) / 180;
    // The view's forward: yaw 0 faces −z, positive turns left (three's rotation about +y).
    const [ax, ay] = p.toSheet(0, 0);
    const [bx, by] = p.toSheet(-Math.sin(yaw) * 10, -Math.cos(yaw) * 10);
    const len = Math.hypot(bx - ax, by - ay);
    const [mx, my] = dir(yawDeg);
    expect((bx - ax) / len).toBeCloseTo(mx, 1);
    expect((by - ay) / len).toBeCloseTo(my, 1);
  });

  it('stays in [0, 360)', () => {
    for (const y of [-720, -180, 0, 179, 180, 540]) {
      const d = facingOnSheetDeg(y);
      expect(d).toBeGreaterThanOrEqual(0);
      expect(d).toBeLessThan(360);
    }
  });
});
