/**
 * Hand-built geometry and the brief's build settings for the nav unit tests (imported by tests
 * only; the game's settings live in `content/tuning/nav.ts`).
 */
import type { NavBuildConfig } from './config';
import type { NavTileInput } from './tile-gen';

export const TEST_CONFIG: NavBuildConfig = {
  agent: { radiusM: 0.35, heightM: 1.8, climbM: 0.4, maxSlopeDeg: 46 },
  cellSizeM: 0.25,
  cellHeightM: 0.1,
  tileSizeM: 64,
  originX: -1024,
  originZ: -1024,
  borderExtraVoxels: 3,
  minRegionArea: 8,
  mergeRegionArea: 20,
  maxSimplificationError: 1.3,
  maxEdgeLengthM: 6,
  maxVerticesPerPoly: 6,
  detailSampleDistanceM: 1.5,
  detailSampleMaxErrorM: 0.1,
};

export type Soup = {
  /** A flat rectangle at height y, facing up. */
  quad(x0: number, z0: number, x1: number, z1: number, y: number): void;
  /** An axis-aligned solid box, faces outward. */
  box(cx: number, cy: number, cz: number, hx: number, hy: number, hz: number): void;
  done(): NavTileInput;
};

/** Triangles by hand: flat grounds and axis-aligned boxes (as surfaces and as solids). */
export function soup(): Soup {
  const p: number[] = [];
  const idx: number[] = [];
  const boxes: number[] = [];
  const vertex = (x: number, y: number, z: number): number => {
    p.push(x, y, z);
    return p.length / 3 - 1;
  };
  // Counter-clockwise from the outside: (b − a) × (c − a) points out.
  const tri = (a: number, b: number, c: number): void => {
    idx.push(a, b, c);
  };
  return {
    quad(x0, z0, x1, z1, y) {
      const a = vertex(x0, y, z0);
      const b = vertex(x0, y, z1);
      const c = vertex(x1, y, z0);
      const d = vertex(x1, y, z1);
      tri(a, b, c);
      tri(c, b, d);
    },
    box(cx, cy, cz, hx, hy, hz) {
      boxes.push(cx, cy, cz, hx, hy, hz, 0, 0, 0, 1);
      const v: number[] = [];
      for (let i = 0; i < 8; i++) {
        v.push(vertex(cx + (i & 1 ? hx : -hx), cy + (i & 2 ? hy : -hy), cz + (i & 4 ? hz : -hz)));
      }
      const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0, g = 0, h = 0] = v;
      const faces: [number, number, number, number][] = [
        // top (+y), bottom (−y), +x, −x, +z, −z: each as two counter-clockwise triangles
        [c, g, d, h],
        [a, b, e, f],
        [b, d, f, h],
        [a, e, c, g],
        [e, f, g, h],
        [a, c, b, d],
      ];
      for (const [q0, q1, q2, q3] of faces) {
        tri(q0, q1, q2);
        tri(q2, q1, q3);
      }
    },
    done: () => ({
      triangles: { positions: new Float32Array(p), indices: new Uint32Array(idx) },
      solids: {
        boxes: new Float32Array(boxes),
        capsules: new Float32Array(0),
        cylinders: new Float32Array(0),
        balls: new Float32Array(0),
        hulls: [],
      },
    }),
  };
}
