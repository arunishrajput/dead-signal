/**
 * The navmesh as line segments for a debug view (P13.1): polygon edges near a point (inner edges
 * once, the mesh's border edges in their own colour), off-mesh links, and a path. Writes into a
 * growable buffer that is reused between refreshes; engine-side and renderer-free (the game turns
 * it into a `LineSegments`). navcat's own debug helpers return fresh objects per call.
 */
import type { NavMesh } from 'navcat';
import { POLY_NEIS_FLAG_EXT_LINK } from 'navcat';
import type { NavWaypoint } from './nav-query';

export type Rgb = readonly [number, number, number];

/** Segment ends: positions (xyz) and colours (rgb), `count` vertices used. */
export type LineBuffer = {
  positions: Float32Array;
  colors: Float32Array;
  count: number;
  /** Bumps when the arrays were replaced (a bigger buffer). */
  generation: number;
};

export function createLineBuffer(vertices = 4096): LineBuffer {
  return {
    positions: new Float32Array(vertices * 3),
    colors: new Float32Array(vertices * 3),
    count: 0,
    generation: 0,
  };
}

/** Growth when a refresh outgrows the buffer, so it rarely reallocates. */
const GROWTH = 1.5;

function vertex(out: LineBuffer, x: number, y: number, z: number, c: Rgb): void {
  if ((out.count + 1) * 3 > out.positions.length) {
    const size = Math.ceil((out.count + 1) * GROWTH) * 3;
    const positions = new Float32Array(size);
    const colors = new Float32Array(size);
    positions.set(out.positions);
    colors.set(out.colors);
    out.positions = positions;
    out.colors = colors;
    out.generation++;
  }
  const i = out.count * 3;
  out.positions[i] = x;
  out.positions[i + 1] = y;
  out.positions[i + 2] = z;
  out.colors[i] = c[0];
  out.colors[i + 1] = c[1];
  out.colors[i + 2] = c[2];
  out.count++;
}

export type NavLineColors = {
  readonly edge: Rgb;
  readonly border: Rgb;
  readonly link: Rgb;
  readonly path: Rgb;
};

/**
 * Rewrites `out` with the mesh's polygon edges in tiles within `radiusM` of (x, z) (whole tiles),
 * its off-mesh links, and `path` as a polyline, each lifted `liftM`. Returns the vertex count.
 */
export function writeNavLines(
  out: LineBuffer,
  mesh: NavMesh,
  x: number,
  z: number,
  radiusM: number,
  liftM: number,
  colors: NavLineColors,
  path: readonly NavWaypoint[] | null,
): number {
  out.count = 0;
  for (const id in mesh.tiles) {
    const tile = mesh.tiles[id];
    if (!tile) continue;
    const [x0, , z0, x1, , z1] = tile.bounds;
    const dx = Math.max(x0 - x, 0, x - x1);
    const dz = Math.max(z0 - z, 0, z - z1);
    if (dx * dx + dz * dz > radiusM * radiusM) continue;
    const v = tile.vertices;
    for (let p = 0; p < tile.polys.length; p++) {
      const poly = tile.polys[p];
      if (!poly) continue;
      const n = poly.vertices.length;
      for (let e = 0; e < n; e++) {
        const nei = poly.neis[e] ?? 0;
        // An inner edge is shared: draw it from the lower-numbered polygon only.
        const inner = nei !== 0 && (nei & POLY_NEIS_FLAG_EXT_LINK) === 0;
        if (inner && nei - 1 < p) continue;
        const a = (poly.vertices[e] ?? 0) * 3;
        const b = (poly.vertices[(e + 1) % n] ?? 0) * 3;
        const c = nei === 0 ? colors.border : colors.edge;
        vertex(out, v[a] ?? 0, (v[a + 1] ?? 0) + liftM, v[a + 2] ?? 0, c);
        vertex(out, v[b] ?? 0, (v[b + 1] ?? 0) + liftM, v[b + 2] ?? 0, c);
      }
    }
  }
  for (const id in mesh.offMeshConnections) {
    const link = mesh.offMeshConnections[id];
    if (!link) continue;
    const [sx, sy, sz] = link.start;
    const [ex, ey, ez] = link.end;
    const lift = liftM * 4;
    vertex(out, sx, sy + lift, sz, colors.link);
    vertex(out, ex, ey + lift, ez, colors.link);
  }
  if (path) {
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1];
      const b = path[i];
      if (!a || !b) continue;
      const lift = liftM * 6;
      vertex(out, a.x, a.y + lift, a.z, colors.path);
      vertex(out, b.x, b.y + lift, b.z, colors.path);
    }
  }
  return out.count;
}
