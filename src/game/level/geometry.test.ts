import { GREYBOX } from '@content/levels/greybox';
import type { BoxDef, HillsDef, RampDef, StairsDef } from '@content/schemas/level.schema';
import { describe, expect, it } from 'vitest';
import {
  expandStairs,
  hillsGrid,
  levelMeshPositions,
  pushBox,
  pushWedge,
  rampRun,
  rampWedge,
} from './geometry';

/** Signed volume of a closed triangle soup: positive when every face winds outward. */
function signedVolume(p: ArrayLike<number>): number {
  let v = 0;
  const at = (k: number): number => p[k] ?? 0;
  for (let i = 0; i < p.length; i += 9) {
    const [ax, ay, az] = [at(i), at(i + 1), at(i + 2)];
    const [bx, by, bz] = [at(i + 3), at(i + 4), at(i + 5)];
    const [cx, cy, cz] = [at(i + 6), at(i + 7), at(i + 8)];
    v += ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

const top = (b: BoxDef): number => b.center[1] + b.size[1] / 2;

const STAIRS: StairsDef = {
  kind: 'stairs',
  start: [1, 0, -4],
  yawDeg: 0,
  stepRise: 0.2,
  stepRun: 0.3,
  steps: 4,
  width: 2,
  landing: 1,
  surface: 'wood',
};

describe('expandStairs', () => {
  it('builds solid steps rising by stepRise, then a landing at full height', () => {
    const boxes = expandStairs(STAIRS);
    expect(boxes).toHaveLength(5);
    boxes.slice(0, 4).forEach((b, i) => {
      expect(top(b)).toBeCloseTo((i + 1) * 0.2);
      expect(b.center[1] - b.size[1] / 2).toBeCloseTo(0);
    });
    const first = boxes[0]!;
    // The first step's front face sits on the start line.
    expect(first.center[2] + first.size[2] / 2).toBeCloseTo(-4);
    const landing = boxes[4]!;
    expect(top(landing)).toBeCloseTo(0.8);
    expect(landing.center[2] - landing.size[2] / 2).toBeCloseTo(-4 - 1.2 - 1);
  });

  it('turns with yaw: 90° climbs toward −x', () => {
    const boxes = expandStairs({ ...STAIRS, yawDeg: 90 });
    const xs = boxes.map((b) => b.center[0]);
    expect(xs[1]!).toBeLessThan(xs[0]!);
    for (const b of boxes) expect(b.center[2]).toBeCloseTo(-4);
  });
});

const RAMP: RampDef = {
  kind: 'ramp',
  start: [0, 0, 0],
  yawDeg: 0,
  angleDeg: 35,
  rise: 2,
  width: 2,
  landing: 3,
  surface: 'stone',
};

describe('rampWedge', () => {
  it('slopes at the given angle and lands at full height', () => {
    const { corners, landing } = rampWedge(RAMP);
    const run = rampRun(RAMP);
    expect(run).toBeCloseTo(2 / Math.tan((35 * Math.PI) / 180));
    // Bottom-front-left (0) to top-back-left (4): rise over run.
    const dy = corners[13]! - corners[1]!;
    const dz = corners[2]! - corners[14]!;
    expect((Math.atan2(dy, dz) * 180) / Math.PI).toBeCloseTo(35);
    expect(landing).not.toBeNull();
    expect(top(landing!)).toBeCloseTo(2);
    expect(landing!.center[2] + landing!.size[2] / 2).toBeCloseTo(-run);
  });

  it('winds every face outward', () => {
    const out: number[] = [];
    pushWedge(out, rampWedge(RAMP));
    expect(out).toHaveLength(8 * 9);
    const run = rampRun(RAMP);
    expect(signedVolume(out)).toBeCloseTo((run * 2 * 2) / 2);
  });
});

describe('pushBox', () => {
  it('emits 12 outward triangles, turned by yaw', () => {
    const out: number[] = [];
    pushBox(out, {
      kind: 'box',
      center: [3, 1, -2],
      size: [2, 1, 4],
      yawDeg: 30,
      surface: 'stone',
    });
    expect(out).toHaveLength(12 * 9);
    expect(signedVolume(out)).toBeCloseTo(8);
  });
});

const HILLS: HillsDef = {
  kind: 'hills',
  center: [10, 0, -5],
  size: [8, 6],
  cells: [8, 6],
  amplitude: 1,
  surface: 'grass',
};

describe('hillsGrid', () => {
  it('is zero on the edges, so it meets the ground flush', () => {
    const { heights, nrows, ncols } = hillsGrid(HILLS);
    for (let c = 0; c <= ncols; c++) {
      expect(heights[0 + c * (nrows + 1)]).toBeCloseTo(0);
      expect(heights[nrows + c * (nrows + 1)]).toBeCloseTo(0);
    }
    expect(Math.max(...heights)).toBeGreaterThan(0.5);
    expect(Math.max(...heights)).toBeLessThanOrEqual(1);
  });

  it('stores heights column-major (rows along z) matching the mesh vertices', () => {
    const { heights, positions, nrows, ncols } = hillsGrid(HILLS);
    expect(nrows).toBe(6);
    expect(ncols).toBe(8);
    for (const [r, c] of [
      [2, 3],
      [5, 1],
      [3, 6],
    ] as const) {
      const i = (r * (ncols + 1) + c) * 3;
      expect(positions[i + 1]).toBeCloseTo(heights[r + c * (nrows + 1)]!);
      expect(positions[i]).toBeCloseTo(10 - 4 + c);
      expect(positions[i + 2]).toBeCloseTo(-5 - 3 + r);
    }
  });

  it('winds triangles to face up', () => {
    const { positions, indices } = hillsGrid({ ...HILLS, amplitude: 0.01 });
    for (let k = 0; k < indices.length; k += 3) {
      const [a, b, c] = [indices[k]! * 3, indices[k + 1]! * 3, indices[k + 2]! * 3];
      const e1 = [positions[b]! - positions[a]!, positions[b + 2]! - positions[a + 2]!];
      const e2 = [positions[c]! - positions[a]!, positions[c + 2]! - positions[a + 2]!];
      // y of (e1 × e2) with the small heights ignored: z1·x2 − x1·z2.
      expect(e1[1]! * e2[0]! - e1[0]! * e2[1]!).toBeGreaterThan(0);
    }
  });
});

describe('the greybox', () => {
  it('builds one mesh per surface in use', () => {
    const meshes = levelMeshPositions(GREYBOX);
    expect([...meshes.keys()].sort()).toEqual(
      ['carpet', 'dirt', 'grass', 'gravel', 'mud', 'puddle', 'stone', 'tin', 'wood'].sort(),
    );
    for (const positions of meshes.values()) expect(positions.length % 9).toBe(0);
  });

  it('keeps every marker inside the boundary wall', () => {
    for (const [name, [x, , z]] of Object.entries(GREYBOX.markers)) {
      expect(Math.abs(x), name).toBeLessThan(44.5);
      expect(Math.abs(z), name).toBeLessThan(44.5);
    }
  });
});
