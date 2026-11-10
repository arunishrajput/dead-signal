/**
 * Collision shapes → triangles for the navmesh voxelizer (ADR-0007), in world space, wound
 * counter-clockwise seen from outside (navcat takes (b − a) × (c − a) as the face normal, y up):
 * heightfields cell by cell along Rapier's diagonal, boxes as 12 triangles, capsules, cylinders
 * and balls as coarse upright prisms round their axis, convex hulls by brute force. Pure; the
 * navmesh worker runs it per tile.
 */
import type { NavTileRect } from './config';
import type { NavHeightfield, NavShapeSet } from './shapes';
import { BALL_STRIDE, BOX_STRIDE, ROUND_STRIDE, rotate } from './shapes';
import type { NavSolids, NavTriangles } from './tile-gen';

/** Appends world-space triangles; vertices aren't shared between shapes. */
type Sink = { positions: number[]; indices: number[] };

const _p = { x: 0, y: 0, z: 0 };

function vertex(
  sink: Sink,
  lx: number,
  ly: number,
  lz: number,
  cx: number,
  cy: number,
  cz: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): number {
  rotate(_p, lx, ly, lz, qx, qy, qz, qw);
  sink.positions.push(cx + _p.x, cy + _p.y, cz + _p.z);
  return sink.positions.length / 3 - 1;
}

/** Corner i of a box: bit 0 → +x, bit 1 → +y, bit 2 → +z. Two triangles per face, outward. */
const BOX_FACES: readonly (readonly [number, number, number, number])[] = [
  [2, 6, 3, 7], // +y
  [0, 1, 4, 5], // −y
  [1, 3, 5, 7], // +x
  [0, 4, 2, 6], // −x
  [4, 5, 6, 7], // +z
  [0, 2, 1, 3], // −z
];

function addBox(sink: Sink, b: Float32Array, i: number): void {
  const cx = b[i] ?? 0;
  const cy = b[i + 1] ?? 0;
  const cz = b[i + 2] ?? 0;
  const hx = b[i + 3] ?? 0;
  const hy = b[i + 4] ?? 0;
  const hz = b[i + 5] ?? 0;
  const qx = b[i + 6] ?? 0;
  const qy = b[i + 7] ?? 0;
  const qz = b[i + 8] ?? 0;
  const qw = b[i + 9] ?? 1;
  const base = sink.positions.length / 3;
  for (let k = 0; k < 8; k++) {
    vertex(sink, k & 1 ? hx : -hx, k & 2 ? hy : -hy, k & 4 ? hz : -hz, cx, cy, cz, qx, qy, qz, qw);
  }
  for (const [a, bb, c, d] of BOX_FACES) {
    sink.indices.push(base + a, base + bb, base + c, base + c, base + bb, base + d);
  }
}

/**
 * An upright prism of `sides` round local y, from −half to +half, turned by the quaternion: a
 * capsule's or cylinder's coarse stand-in (the solid fill keeps the round shape exactly).
 */
function addPrism(
  sink: Sink,
  sides: number,
  radius: number,
  half: number,
  cx: number,
  cy: number,
  cz: number,
  qx: number,
  qy: number,
  qz: number,
  qw: number,
): void {
  const base = sink.positions.length / 3;
  for (let k = 0; k < sides; k++) {
    const a = (k / sides) * Math.PI * 2;
    const x = Math.cos(a) * radius;
    const z = Math.sin(a) * radius;
    vertex(sink, x, -half, z, cx, cy, cz, qx, qy, qz, qw);
    vertex(sink, x, half, z, cx, cy, cz, qx, qy, qz, qw);
  }
  const bottom = vertex(sink, 0, -half, 0, cx, cy, cz, qx, qy, qz, qw);
  const top = vertex(sink, 0, half, 0, cx, cy, cz, qx, qy, qz, qw);
  for (let k = 0; k < sides; k++) {
    const b0 = base + k * 2;
    const t0 = b0 + 1;
    const b1 = base + ((k + 1) % sides) * 2;
    const t1 = b1 + 1;
    // Walls (outward as the angle runs from +x towards +z), then the caps' fans.
    sink.indices.push(b0, t0, b1, b1, t0, t1, top, t1, t0, bottom, b0, b1);
  }
}

function addHeightfield(sink: Sink, f: NavHeightfield, clip: NavTileRect | null): void {
  const cellW = f.scaleX / f.ncols;
  const cellD = f.scaleZ / f.nrows;
  const minX = f.x - f.scaleX / 2;
  const minZ = f.z - f.scaleZ / 2;
  let j0 = 0;
  let j1 = f.ncols;
  let i0 = 0;
  let i1 = f.nrows;
  if (clip) {
    j0 = Math.max(0, Math.floor((clip.x0 - minX) / cellW));
    j1 = Math.min(f.ncols, Math.ceil((clip.x1 - minX) / cellW));
    i0 = Math.max(0, Math.floor((clip.z0 - minZ) / cellD));
    i1 = Math.min(f.nrows, Math.ceil((clip.z1 - minZ) / cellD));
    if (j0 >= j1 || i0 >= i1) return;
  }
  const rows = f.nrows + 1;
  const cols = j1 - j0 + 1;
  const base = sink.positions.length / 3;
  // Vertices of the clipped grid, column by column (x), rows along z.
  for (let j = j0; j <= j1; j++) {
    for (let i = i0; i <= i1; i++) {
      const h = f.heights[i + j * rows] ?? 0;
      sink.positions.push(minX + j * cellW, f.y + h * f.scaleY, minZ + i * cellD);
    }
  }
  const span = i1 - i0 + 1;
  for (let j = 0; j < cols - 1; j++) {
    for (let i = 0; i < span - 1; i++) {
      const v00 = base + i + j * span;
      const v01 = v00 + 1; // +z
      const v10 = v00 + span; // +x
      const v11 = v10 + 1;
      // Counter-clockwise from above, split along v10–v01 (Rapier's diagonal).
      sink.indices.push(v00, v01, v10, v10, v01, v11);
    }
  }
}

/** A convex hull's faces from its points, wound outward (brute force: fine for a few dozen). */
export function hullTriangles(points: Float32Array, epsilon = 1e-5): NavTriangles {
  const n = Math.floor(points.length / 3);
  const indices: number[] = [];
  const px = (k: number): number => points[k * 3] ?? 0;
  const py = (k: number): number => points[k * 3 + 1] ?? 0;
  const pz = (k: number): number => points[k * 3 + 2] ?? 0;
  for (let a = 0; a < n; a++) {
    for (let b = a + 1; b < n; b++) {
      for (let c = b + 1; c < n; c++) {
        const ux = px(b) - px(a);
        const uy = py(b) - py(a);
        const uz = pz(b) - pz(a);
        const vx = px(c) - px(a);
        const vy = py(c) - py(a);
        const vz = pz(c) - pz(a);
        const nx = uy * vz - uz * vy;
        const ny = uz * vx - ux * vz;
        const nz = ux * vy - uy * vx;
        const len = Math.hypot(nx, ny, nz);
        if (len < epsilon) continue;
        let above = 0;
        let below = 0;
        for (let k = 0; k < n; k++) {
          const d = (nx * (px(k) - px(a)) + ny * (py(k) - py(a)) + nz * (pz(k) - pz(a))) / len;
          if (d > epsilon) above++;
          else if (d < -epsilon) below++;
        }
        // Every other point behind the plane: a face as wound; all in front: reversed.
        if (above === 0 && below > 0) indices.push(a, b, c);
        else if (below === 0 && above > 0) indices.push(a, c, b);
      }
    }
  }
  return { positions: points, indices: new Uint32Array(indices) };
}

function overlaps(clip: NavTileRect | null, x: number, z: number, r: number): boolean {
  return !clip || (x + r >= clip.x0 && x - r <= clip.x1 && z + r >= clip.z0 && z - r <= clip.z1);
}

/**
 * Every shape's surface as one triangle list. With `clip`, heightfields keep only the cells over
 * it and other shapes are dropped when their bounding circle misses it.
 */
export function triangulateShapes(
  set: NavShapeSet,
  clip: NavTileRect | null,
  prismSides: number,
): NavTriangles {
  const sink: Sink = { positions: [], indices: [] };
  for (const f of set.heightfields) addHeightfield(sink, f, clip);
  const { boxes, capsules, cylinders, balls } = set;
  for (let i = 0; i + BOX_STRIDE <= boxes.length; i += BOX_STRIDE) {
    const reach = Math.hypot(boxes[i + 3] ?? 0, boxes[i + 4] ?? 0, boxes[i + 5] ?? 0);
    if (overlaps(clip, boxes[i] ?? 0, boxes[i + 2] ?? 0, reach)) addBox(sink, boxes, i);
  }
  const rounds = (list: Float32Array, capsule: boolean): void => {
    for (let i = 0; i + ROUND_STRIDE <= list.length; i += ROUND_STRIDE) {
      const radius = list[i + 4] ?? 0;
      // A capsule's caps reach past the segment: the prism covers them.
      const half = (list[i + 3] ?? 0) + (capsule ? radius : 0);
      const cx = list[i] ?? 0;
      const cz = list[i + 2] ?? 0;
      if (!overlaps(clip, cx, cz, half + radius)) continue;
      const q = [list[i + 5] ?? 0, list[i + 6] ?? 0, list[i + 7] ?? 0, list[i + 8] ?? 1] as const;
      addPrism(sink, prismSides, radius, half, cx, list[i + 1] ?? 0, cz, q[0], q[1], q[2], q[3]);
    }
  };
  rounds(capsules, true);
  rounds(cylinders, false);
  for (let i = 0; i + BALL_STRIDE <= balls.length; i += BALL_STRIDE) {
    const r = balls[i + 3] ?? 0;
    const cx = balls[i] ?? 0;
    const cz = balls[i + 2] ?? 0;
    if (overlaps(clip, cx, cz, r))
      addPrism(sink, prismSides, r, r, cx, balls[i + 1] ?? 0, cz, 0, 0, 0, 1);
  }
  for (const hull of set.hulls) {
    const t = hullTriangles(hull);
    const base = sink.positions.length / 3;
    for (let k = 0; k < hull.length; k++) sink.positions.push(hull[k] ?? 0);
    for (let k = 0; k < t.indices.length; k++) sink.indices.push(base + (t.indices[k] ?? 0));
  }
  return { positions: new Float32Array(sink.positions), indices: new Uint32Array(sink.indices) };
}

/** The set's closed shapes as solids for `generateNavTile` (hulls triangulated). */
export function solidsOf(set: NavShapeSet): NavSolids {
  return {
    boxes: set.boxes,
    capsules: set.capsules,
    cylinders: set.cylinders,
    balls: set.balls,
    hulls: set.hulls.map((h) => hullTriangles(h)),
  };
}
