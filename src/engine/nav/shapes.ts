/**
 * Collision shapes as the navmesh worker takes them (ADR-0007): compact, packed into typed arrays
 * that transfer instead of copying, in world space. The main thread reads them off the level's
 * static colliders; the worker turns them into triangles (`triangulate.ts`) for the walkable
 * surfaces and fills the solid ones (`tile-gen.ts`) so their insides never read as floor.
 */

/** Boxes: centre (3), half extents (3), rotation quaternion (x, y, z, w). */
export const BOX_STRIDE = 10;
/** Capsules and cylinders: centre (3), half height of the axis segment, radius, rotation (4). The
 * axis is local y (Rapier's). A capsule's caps reach `radius` past the segment's ends. */
export const ROUND_STRIDE = 9;
/** Balls: centre (3), radius. */
export const BALL_STRIDE = 4;

/**
 * A heightfield in Rapier's layout: `(nrows + 1) × (ncols + 1)` heights, column-major (index =
 * row + col × (nrows + 1)), rows along z, columns along x, centred on (x, z) and spanning
 * `scaleX × scaleZ`; a height h stands at y + h × scaleY. Each cell splits along its
 * (+x corner, +z corner) diagonal, as Rapier's does.
 */
export type NavHeightfield = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly nrows: number;
  readonly ncols: number;
  readonly scaleX: number;
  readonly scaleY: number;
  readonly scaleZ: number;
  readonly heights: Float32Array;
};

export type NavShapeSet = {
  readonly boxes: Float32Array;
  readonly capsules: Float32Array;
  readonly cylinders: Float32Array;
  readonly balls: Float32Array;
  readonly heightfields: readonly NavHeightfield[];
  /** Convex hulls: each a list of world-space points (x, y, z, …). */
  readonly hulls: readonly Float32Array[];
};

const NONE = new Float32Array(0);

export function emptyShapeSet(): NavShapeSet {
  return { boxes: NONE, capsules: NONE, cylinders: NONE, balls: NONE, heightfields: [], hulls: [] };
}

/** The set's buffers, to transfer to a worker. */
export function shapeBuffers(set: NavShapeSet): ArrayBuffer[] {
  const out: ArrayBuffer[] = [];
  const add = (a: Float32Array): void => {
    if (a.byteLength > 0 && a.buffer instanceof ArrayBuffer && !out.includes(a.buffer)) {
      out.push(a.buffer);
    }
  };
  add(set.boxes);
  add(set.capsules);
  add(set.cylinders);
  add(set.balls);
  for (const h of set.heightfields) add(h.heights);
  for (const h of set.hulls) add(h);
  return out;
}

/**
 * Grows packed shape arrays without reallocating every push (the main thread gathers a tile's
 * shapes into one of these, then `take()`s exact-size copies to post).
 */
export type ShapeSetBuilder = {
  box(
    cx: number,
    cy: number,
    cz: number,
    hx: number,
    hy: number,
    hz: number,
    qx: number,
    qy: number,
    qz: number,
    qw: number,
  ): void;
  round(
    kind: 'capsule' | 'cylinder',
    cx: number,
    cy: number,
    cz: number,
    halfHeight: number,
    radius: number,
    qx: number,
    qy: number,
    qz: number,
    qw: number,
  ): void;
  ball(cx: number, cy: number, cz: number, radius: number): void;
  heightfield(field: NavHeightfield): void;
  hull(points: Float32Array): void;
  readonly count: number;
  /** The shapes so far as a set (fresh arrays), then empties the builder. */
  take(): NavShapeSet;
};

type Packed = { data: Float32Array; length: number };

function push(p: Packed, values: readonly number[]): void {
  if (p.length + values.length > p.data.length) {
    const grown = new Float32Array(Math.max(64, (p.length + values.length) * 2));
    grown.set(p.data.subarray(0, p.length));
    p.data = grown;
  }
  for (let i = 0; i < values.length; i++) p.data[p.length + i] = values[i] ?? 0;
  p.length += values.length;
}

export function createShapeSetBuilder(): ShapeSetBuilder {
  const boxes: Packed = { data: new Float32Array(BOX_STRIDE * 64), length: 0 };
  const capsules: Packed = { data: new Float32Array(ROUND_STRIDE * 64), length: 0 };
  const cylinders: Packed = { data: new Float32Array(ROUND_STRIDE * 16), length: 0 };
  const balls: Packed = { data: new Float32Array(BALL_STRIDE * 64), length: 0 };
  let heightfields: NavHeightfield[] = [];
  let hulls: Float32Array[] = [];
  // One scratch array per stride, so a push allocates nothing.
  const b = new Array<number>(BOX_STRIDE).fill(0);
  const r = new Array<number>(ROUND_STRIDE).fill(0);
  const s = new Array<number>(BALL_STRIDE).fill(0);
  let count = 0;
  return {
    box(cx, cy, cz, hx, hy, hz, qx, qy, qz, qw) {
      b[0] = cx;
      b[1] = cy;
      b[2] = cz;
      b[3] = hx;
      b[4] = hy;
      b[5] = hz;
      b[6] = qx;
      b[7] = qy;
      b[8] = qz;
      b[9] = qw;
      push(boxes, b);
      count++;
    },
    round(kind, cx, cy, cz, halfHeight, radius, qx, qy, qz, qw) {
      r[0] = cx;
      r[1] = cy;
      r[2] = cz;
      r[3] = halfHeight;
      r[4] = radius;
      r[5] = qx;
      r[6] = qy;
      r[7] = qz;
      r[8] = qw;
      push(kind === 'capsule' ? capsules : cylinders, r);
      count++;
    },
    ball(cx, cy, cz, radius) {
      s[0] = cx;
      s[1] = cy;
      s[2] = cz;
      s[3] = radius;
      push(balls, s);
      count++;
    },
    heightfield(field) {
      heightfields.push(field);
      count++;
    },
    hull(points) {
      hulls.push(points);
      count++;
    },
    get count() {
      return count;
    },
    take() {
      const set: NavShapeSet = {
        boxes: boxes.data.slice(0, boxes.length),
        capsules: capsules.data.slice(0, capsules.length),
        cylinders: cylinders.data.slice(0, cylinders.length),
        balls: balls.data.slice(0, balls.length),
        heightfields,
        hulls,
      };
      boxes.length = 0;
      capsules.length = 0;
      cylinders.length = 0;
      balls.length = 0;
      heightfields = [];
      hulls = [];
      count = 0;
      return set;
    },
  };
}

/** Rotates (x, y, z) by the unit quaternion (qx, qy, qz, qw) into `out`. */
export function rotate(
  out: { x: number; y: number; z: number },
  x: number,
  y: number,
  z: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): void {
  // v' = v + 2w (q × v) + 2 q × (q × v)
  const tx = 2 * (qy * z - qz * y);
  const ty = 2 * (qz * x - qx * z);
  const tz = 2 * (qx * y - qy * x);
  out.x = x + qw * tx + (qy * tz - qz * ty);
  out.y = y + qw * ty + (qz * tx - qx * tz);
  out.z = z + qw * tz + (qx * ty - qy * tx);
}
