import type {
  BoxDef,
  HillsDef,
  LevelDef,
  RampDef,
  StairsDef,
  Vec3Tuple,
} from '@content/schemas/level.schema';
import type { SurfaceId } from '@content/world/surfaces';

/**
 * Level geometry as plain numbers, shared by the meshes and the colliders so the two can't drift
 * apart. Pure: no three.js or Rapier. Yaw follows three.js (a rotation about +y; yaw 0 faces −z).
 */

const DEG = Math.PI / 180;

/** Local (x, z) turned by `yawRad` about +y, as three's `makeRotationY` does. */
function turn(x: number, z: number, yawRad: number): [number, number] {
  const c = Math.cos(yawRad);
  const s = Math.sin(yawRad);
  return [c * x + s * z, -s * x + c * z];
}

function boxAt(
  origin: Vec3Tuple,
  yawDeg: number,
  local: Vec3Tuple,
  size: Vec3Tuple,
  surface: SurfaceId,
): BoxDef {
  const [x, z] = turn(local[0], local[2], yawDeg * DEG);
  return {
    kind: 'box',
    center: [origin[0] + x, origin[1] + local[1], origin[2] + z],
    size,
    yawDeg,
    surface,
  };
}

/** Solid steps (each from the ground up, so nothing hangs in the air) plus the landing. */
export function expandStairs(def: StairsDef): BoxDef[] {
  const boxes: BoxDef[] = [];
  for (let i = 0; i < def.steps; i++) {
    const height = (i + 1) * def.stepRise;
    const local: Vec3Tuple = [0, height / 2, -(i + 0.5) * def.stepRun];
    boxes.push(boxAt(def.start, def.yawDeg, local, [def.width, height, def.stepRun], def.surface));
  }
  if (def.landing > 0) {
    const height = def.steps * def.stepRise;
    const local: Vec3Tuple = [0, height / 2, -(def.steps * def.stepRun + def.landing / 2)];
    boxes.push(boxAt(def.start, def.yawDeg, local, [def.width, height, def.landing], def.surface));
  }
  return boxes;
}

export type Wedge = {
  /** Six corners, xyz each: bottom-front L/R, bottom-back L/R, top-back L/R. */
  readonly corners: Float32Array;
  readonly landing: BoxDef | null;
};

/** Horizontal length of a ramp's slope. */
export function rampRun(def: RampDef): number {
  return def.rise / Math.tan(def.angleDeg * DEG);
}

export function rampWedge(def: RampDef): Wedge {
  const run = rampRun(def);
  const w = def.width / 2;
  const local: readonly Vec3Tuple[] = [
    [-w, 0, 0],
    [w, 0, 0],
    [-w, 0, -run],
    [w, 0, -run],
    [-w, def.rise, -run],
    [w, def.rise, -run],
  ];
  const corners = new Float32Array(18);
  local.forEach(([x, y, z], i) => {
    const [tx, tz] = turn(x, z, def.yawDeg * DEG);
    corners[i * 3] = def.start[0] + tx;
    corners[i * 3 + 1] = def.start[1] + y;
    corners[i * 3 + 2] = def.start[2] + tz;
  });
  const landing =
    def.landing > 0
      ? boxAt(
          def.start,
          def.yawDeg,
          [0, def.rise / 2, -(run + def.landing / 2)],
          [def.width, def.rise, def.landing],
          def.surface,
        )
      : null;
  return { corners, landing };
}

/** The level's boxes and wedges, with stairs and ramp landings expanded. Hills stay separate. */
export function levelSolids(level: LevelDef): {
  readonly boxes: readonly BoxDef[];
  readonly wedges: readonly (Wedge & { readonly surface: SurfaceId })[];
  readonly hills: readonly HillsDef[];
} {
  const boxes: BoxDef[] = [];
  const wedges: (Wedge & { surface: SurfaceId })[] = [];
  const hills: HillsDef[] = [];
  for (const solid of level.solids) {
    switch (solid.kind) {
      case 'box':
        boxes.push(solid);
        break;
      case 'stairs':
        boxes.push(...expandStairs(solid));
        break;
      case 'ramp': {
        const wedge = rampWedge(solid);
        wedges.push({ ...wedge, surface: solid.surface });
        if (wedge.landing) boxes.push(wedge.landing);
        break;
      }
      case 'hills':
        hills.push(solid);
        break;
    }
  }
  return { boxes, wedges, hills };
}

// Box corners: bit 0 = +x, bit 1 = +y, bit 2 = +z. Faces counter-clockwise seen from outside.
const BOX_FACES: readonly (readonly [number, number, number, number])[] = [
  [5, 1, 3, 7], // +x
  [0, 4, 6, 2], // −x
  [2, 6, 7, 3], // +y
  [0, 1, 5, 4], // −y
  [4, 5, 7, 6], // +z
  [0, 2, 3, 1], // −z
];

// Wedge corners as in rampWedge: 0 BFL, 1 BFR, 2 BBL, 3 BBR, 4 TBL, 5 TBR.
const WEDGE_TRIANGLES: readonly (readonly [number, number, number])[] = [
  [0, 1, 5],
  [0, 5, 4], // slope
  [2, 4, 5],
  [2, 5, 3], // back
  [0, 2, 3],
  [0, 3, 1], // bottom
  [0, 4, 2], // left
  [1, 3, 5], // right
];

function pushTriangle(out: number[], c: ArrayLike<number>, a: number, b: number, d: number): void {
  for (const i of [a, b, d]) out.push(c[i * 3] ?? 0, c[i * 3 + 1] ?? 0, c[i * 3 + 2] ?? 0);
}

/** A box's 12 triangles (non-indexed positions) appended to `out`. */
export function pushBox(out: number[], box: BoxDef): void {
  const [hx, hy, hz] = [box.size[0] / 2, box.size[1] / 2, box.size[2] / 2];
  const corners = new Float32Array(24);
  for (let i = 0; i < 8; i++) {
    const [x, z] = turn(i & 1 ? hx : -hx, i & 4 ? hz : -hz, box.yawDeg * DEG);
    corners[i * 3] = box.center[0] + x;
    corners[i * 3 + 1] = box.center[1] + (i & 2 ? hy : -hy);
    corners[i * 3 + 2] = box.center[2] + z;
  }
  for (const [a, b, c, d] of BOX_FACES) {
    pushTriangle(out, corners, a, b, c);
    pushTriangle(out, corners, a, c, d);
  }
}

export function pushWedge(out: number[], wedge: Wedge): void {
  for (const [a, b, c] of WEDGE_TRIANGLES) pushTriangle(out, wedge.corners, a, b, c);
}

/** Non-indexed triangle positions per surface: one mesh (one draw call) per surface. */
export function levelMeshPositions(level: LevelDef): Map<SurfaceId, Float32Array> {
  const { boxes, wedges } = levelSolids(level);
  const bySurface = new Map<SurfaceId, number[]>();
  const listFor = (surface: SurfaceId): number[] => {
    let list = bySurface.get(surface);
    if (!list) {
      list = [];
      bySurface.set(surface, list);
    }
    return list;
  };
  for (const box of boxes) pushBox(listFor(box.surface), box);
  for (const wedge of wedges) pushWedge(listFor(wedge.surface), wedge);
  return new Map([...bySurface].map(([surface, list]) => [surface, new Float32Array(list)]));
}

/** Hill height at (u, v) in [0, 1]²: zero on the edges, up to `amplitude` inside. */
export function hillHeight(def: HillsDef, u: number, v: number): number {
  const envelope = Math.sin(Math.PI * u) * Math.sin(Math.PI * v);
  const ripple = 0.7 + 0.3 * Math.sin(2 * Math.PI * (1.3 * u + 0.6 * v));
  return Math.max(0, def.amplitude * envelope * ripple);
}

export type HillsGrid = {
  /** Cells along z (Rapier's rows) and x (its columns). */
  readonly nrows: number;
  readonly ncols: number;
  /** (nrows + 1) × (ncols + 1) heights, column-major as Rapier wants: index = row + col × (nrows + 1). */
  readonly heights: Float32Array;
  /** Mesh vertices (xyz, world space) row by row, and triangle indices facing up. */
  readonly positions: Float32Array;
  readonly indices: Uint32Array;
};

/** One sampling of the hills for both the heightfield collider and its mesh. */
export function hillsGrid(def: HillsDef): HillsGrid {
  const [ncols, nrows] = def.cells;
  const [sx, sz] = def.size;
  const heights = new Float32Array((nrows + 1) * (ncols + 1));
  const positions = new Float32Array((nrows + 1) * (ncols + 1) * 3);
  for (let r = 0; r <= nrows; r++) {
    for (let c = 0; c <= ncols; c++) {
      const h = hillHeight(def, c / ncols, r / nrows);
      heights[r + c * (nrows + 1)] = h;
      const i = (r * (ncols + 1) + c) * 3;
      positions[i] = def.center[0] - sx / 2 + (c / ncols) * sx;
      positions[i + 1] = def.center[1] + h;
      positions[i + 2] = def.center[2] - sz / 2 + (r / nrows) * sz;
    }
  }
  const indices = new Uint32Array(nrows * ncols * 6);
  let k = 0;
  for (let r = 0; r < nrows; r++) {
    for (let c = 0; c < ncols; c++) {
      const v00 = r * (ncols + 1) + c;
      const v10 = v00 + 1; // +x
      const v01 = v00 + ncols + 1; // +z
      const v11 = v01 + 1;
      indices.set([v00, v01, v10, v10, v01, v11], k);
      k += 6;
    }
  }
  return { nrows, ncols, heights, positions, indices };
}
