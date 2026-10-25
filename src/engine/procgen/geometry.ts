/**
 * Procedural geometry as plain typed arrays (`GeometryData`), so workers can build and transfer
 * it (P4 chunks, P10 buildings); `toBufferGeometry` turns it into three geometry on the main
 * thread. Units are metres, y is up, faces wind counter-clockwise seen from outside, and UVs
 * are world-scale: one UV unit per `uvScaleM` metres (default 1), so a texture set tiles at its
 * real size with `repeat = 1 / sizeM`.
 */
import type { Matrix4 } from 'three/webgpu';
import { Matrix3, ShapeUtils, Vector2, Vector3 } from 'three/webgpu';

export type GeometryData = {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
};

type V3 = readonly [number, number, number];

/** Accumulates vertices and triangles; triangles are wound to face their given normal. */
function createBuilder() {
  const p: number[] = [];
  const n: number[] = [];
  const t: number[] = [];
  const idx: number[] = [];
  const vertex = (pos: V3, normal: V3, u: number, v: number): number => {
    p.push(pos[0], pos[1], pos[2]);
    n.push(normal[0], normal[1], normal[2]);
    t.push(u, v);
    return p.length / 3 - 1;
  };
  const at = (i: number, c: number): number => p[i * 3 + c] ?? 0;
  /** Adds a, b, c, swapping the winding if it would face away from `normal`. */
  const tri = (a: number, b: number, c: number, normal: V3): void => {
    const e1x = at(b, 0) - at(a, 0);
    const e1y = at(b, 1) - at(a, 1);
    const e1z = at(b, 2) - at(a, 2);
    const e2x = at(c, 0) - at(a, 0);
    const e2y = at(c, 1) - at(a, 1);
    const e2z = at(c, 2) - at(a, 2);
    const cx = e1y * e2z - e1z * e2y;
    const cy = e1z * e2x - e1x * e2z;
    const cz = e1x * e2y - e1y * e2x;
    const facing = cx * normal[0] + cy * normal[1] + cz * normal[2];
    if (facing >= 0) idx.push(a, b, c);
    else idx.push(a, c, b);
  };
  /** A flat quad from 4 corners in order around its edge. */
  const quad = (corners: readonly V3[], normal: V3, uv: (p: V3) => [number, number]): void => {
    const ids = corners.map((c) => {
      const [u, v] = uv(c);
      return vertex(c, normal, u, v);
    });
    const [a, b, c, d] = ids as [number, number, number, number]; // four corners by contract
    tri(a, b, c, normal);
    tri(a, c, d, normal);
  };
  const build = (): GeometryData => ({
    positions: new Float32Array(p),
    normals: new Float32Array(n),
    uvs: new Float32Array(t),
    indices: p.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx),
  });
  return { vertex, tri, quad, build };
}

const normalize = (v: V3): V3 => {
  const len = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / len, v[1] / len, v[2] / len];
};

/**
 * Box-projected UVs: the plane facing the normal's dominant axis, oriented so textures stand
 * upright on walls seen from outside.
 */
export function boxUv(p: V3, n: V3, uvScaleM: number): [number, number] {
  const ax = Math.abs(n[0]);
  const ay = Math.abs(n[1]);
  const az = Math.abs(n[2]);
  let u: number;
  let v: number;
  if (ax >= ay && ax >= az) {
    u = n[0] > 0 ? -p[2] : p[2];
    v = p[1];
  } else if (ay >= az) {
    u = p[0];
    v = n[1] > 0 ? -p[2] : p[2];
  } else {
    u = n[2] > 0 ? p[0] : -p[0];
    v = p[1];
  }
  return [u / uvScaleM, v / uvScaleM];
}

export type BoxOptions = {
  readonly size: V3;
  readonly center?: V3;
  readonly uvScaleM?: number;
};

/** A box with world-scale, box-projected UVs (24 vertices, 12 triangles). */
export function uvBox(o: BoxOptions): GeometryData {
  return chamferBox({ ...o, bevelM: 0 });
}

export type ChamferBoxOptions = BoxOptions & {
  /** Width of the 45° bevel on every edge; corners get a triangle. 0 gives a plain box. */
  readonly bevelM: number;
};

/**
 * "Bevel-lite": a box whose edges are cut by a 45° chamfer, so silhouettes and edges catch the
 * torch like real masonry or timber instead of razor-sharp CG corners. Flat-shaded faces:
 * 6 + 12 + 8 = 26 faces, 44 triangles.
 */
export function chamferBox(o: ChamferBoxOptions): GeometryData {
  const s = o.uvScaleM ?? 1;
  const c = o.center ?? [0, 0, 0];
  const h: V3 = [o.size[0] / 2, o.size[1] / 2, o.size[2] / 2];
  const b = Math.max(0, Math.min(o.bevelM, Math.min(h[0], h[1], h[2]) * 0.99));
  const g = createBuilder();
  const uv = (n: V3) => (p: V3) => boxUv(p, n, s);
  const point = (i: number, vi: number, j: number, vj: number, k: number, vk: number): V3 => {
    const out: [number, number, number] = [0, 0, 0];
    out[i] = vi;
    out[j] = vj;
    out[k] = vk;
    return [out[0] + c[0], out[1] + c[1], out[2] + c[2]];
  };
  const axes = [0, 1, 2] as const;
  const signs = [-1, 1] as const;
  const half = (i: number): number => h[i] ?? 0;

  for (const i of axes) {
    const j = (i + 1) % 3;
    const k = (i + 2) % 3;
    for (const si of signs) {
      const n: [number, number, number] = [0, 0, 0];
      n[i] = si;
      const x = si * half(i);
      const ej = half(j) - b;
      const ek = half(k) - b;
      g.quad(
        [
          point(i, x, j, -ej, k, -ek),
          point(i, x, j, ej, k, -ek),
          point(i, x, j, ej, k, ek),
          point(i, x, j, -ej, k, ek),
        ],
        n,
        uv(n),
      );
    }
  }
  if (b > 0) {
    // Edge chamfers between faces i and j, running along k.
    for (const i of axes) {
      const j = (i + 1) % 3;
      const k = (i + 2) % 3;
      const ek = half(k) - b;
      for (const si of signs) {
        for (const sj of signs) {
          const nRaw: [number, number, number] = [0, 0, 0];
          nRaw[i] = si;
          nRaw[j] = sj;
          const n = normalize(nRaw);
          const a1 = si * half(i);
          const a2 = sj * (half(j) - b);
          const b1 = si * (half(i) - b);
          const b2 = sj * half(j);
          g.quad(
            [
              point(i, a1, j, a2, k, -ek),
              point(i, a1, j, a2, k, ek),
              point(i, b1, j, b2, k, ek),
              point(i, b1, j, b2, k, -ek),
            ],
            n,
            uv(n),
          );
        }
      }
    }
    // Corner triangles.
    for (const sx of signs) {
      for (const sy of signs) {
        for (const sz of signs) {
          const n = normalize([sx, sy, sz]);
          const corners: V3[] = [
            [sx * h[0] + c[0], sy * (h[1] - b) + c[1], sz * (h[2] - b) + c[2]],
            [sx * (h[0] - b) + c[0], sy * h[1] + c[1], sz * (h[2] - b) + c[2]],
            [sx * (h[0] - b) + c[0], sy * (h[1] - b) + c[1], sz * h[2] + c[2]],
          ];
          const ids = corners.map((p) => {
            const [u, v] = boxUv(p, n, s);
            return g.vertex(p, n, u, v);
          });
          g.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, n);
        }
      }
    }
  }
  return g.build();
}

export type CylinderOptions = {
  readonly radiusBottom: number;
  readonly radiusTop: number;
  /** From y = 0 (the base sits on the origin) to y = height. */
  readonly height: number;
  readonly radialSegments: number;
  readonly heightSegments?: number;
  readonly caps?: boolean;
  readonly uvScaleM?: number;
};

/** A (truncated) cone standing on the origin: poles, posts, pipes, tree trunks. */
export function cylinder(o: CylinderOptions): GeometryData {
  const s = o.uvScaleM ?? 1;
  const seg = Math.max(3, Math.floor(o.radialSegments));
  const hseg = Math.max(1, Math.floor(o.heightSegments ?? 1));
  const g = createBuilder();
  // Side normals tilt by the taper: (cos θ, (rB − rT) / h, sin θ), normalized.
  const slope = (o.radiusBottom - o.radiusTop) / o.height;
  const circumference = Math.PI * (o.radiusBottom + o.radiusTop);
  const rows: number[][] = [];
  for (let y = 0; y <= hseg; y++) {
    const t = y / hseg;
    const r = o.radiusBottom + (o.radiusTop - o.radiusBottom) * t;
    const row: number[] = [];
    for (let x = 0; x <= seg; x++) {
      const a = (x / seg) * Math.PI * 2;
      const cos = Math.cos(a);
      const sin = Math.sin(a);
      row.push(
        g.vertex(
          [cos * r, t * o.height, sin * r],
          normalize([cos, slope, sin]),
          (x / seg) * (circumference / s),
          (t * o.height) / s,
        ),
      );
    }
    rows.push(row);
  }
  for (let y = 0; y < hseg; y++) {
    for (let x = 0; x < seg; x++) {
      const a = rows[y]?.[x] ?? 0;
      const b = rows[y]?.[x + 1] ?? 0;
      const c = rows[y + 1]?.[x + 1] ?? 0;
      const d = rows[y + 1]?.[x] ?? 0;
      // The outward normal at the quad's middle angle.
      const mid = ((x + 0.5) / seg) * Math.PI * 2;
      const n: V3 = [Math.cos(mid), slope, Math.sin(mid)];
      g.tri(a, b, c, n);
      g.tri(a, c, d, n);
    }
  }
  if (o.caps ?? true) {
    for (const [y, r, ny] of [
      [0, o.radiusBottom, -1],
      [o.height, o.radiusTop, 1],
    ] as const) {
      if (r <= 0) continue;
      const n: V3 = [0, ny, 0];
      const center = g.vertex([0, y, 0], n, 0, 0);
      const ring: number[] = [];
      for (let x = 0; x < seg; x++) {
        const a = (x / seg) * Math.PI * 2;
        const p: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
        ring.push(g.vertex(p, n, p[0] / s, p[2] / s));
      }
      for (let x = 0; x < seg; x++) g.tri(center, ring[x] ?? 0, ring[(x + 1) % seg] ?? 0, n);
    }
  }
  return g.build();
}

export type ExtrudeOptions = {
  /** Height of the prism, from y = 0. */
  readonly heightM: number;
  readonly caps?: { readonly top?: boolean; readonly bottom?: boolean };
  readonly uvScaleM?: number;
};

/**
 * Extrudes a footprint polygon in the x–z plane straight up: walls, plinths, kerbs, steps. Either
 * winding works. Walls are flat-shaded per edge; UVs run along the perimeter.
 */
export function extrude(
  footprint: readonly (readonly [number, number])[],
  o: ExtrudeOptions,
): GeometryData {
  if (footprint.length < 3) throw new Error('extrude() needs a polygon of at least 3 points');
  const s = o.uvScaleM ?? 1;
  const h = o.heightM;
  const g = createBuilder();
  let area2 = 0;
  for (let i = 0; i < footprint.length; i++) {
    const [x0, z0] = footprint[i] ?? [0, 0];
    const [x1, z1] = footprint[(i + 1) % footprint.length] ?? [0, 0];
    area2 += x0 * z1 - x1 * z0;
  }
  const side = Math.sign(area2) || 1;
  let along = 0;
  for (let i = 0; i < footprint.length; i++) {
    const [x0, z0] = footprint[i] ?? [0, 0];
    const [x1, z1] = footprint[(i + 1) % footprint.length] ?? [0, 0];
    const len = Math.hypot(x1 - x0, z1 - z0);
    if (len === 0) continue;
    // For a polygon with positive x–z area, outward is the right-hand side of each edge.
    const n = normalize([side * (z1 - z0), 0, side * -(x1 - x0)]);
    const u0 = along / s;
    const u1 = (along + len) / s;
    const ids = [
      g.vertex([x0, 0, z0], n, u0, 0),
      g.vertex([x1, 0, z1], n, u1, 0),
      g.vertex([x1, h, z1], n, u1, h / s),
      g.vertex([x0, h, z0], n, u0, h / s),
    ];
    g.tri(ids[0] ?? 0, ids[1] ?? 0, ids[2] ?? 0, n);
    g.tri(ids[0] ?? 0, ids[2] ?? 0, ids[3] ?? 0, n);
    along += len;
  }
  const contour = footprint.map(([x, z]) => new Vector2(x, z));
  const triangles = ShapeUtils.triangulateShape(contour, []);
  for (const [y, ny, on] of [
    [0, -1, o.caps?.bottom ?? true],
    [h, 1, o.caps?.top ?? true],
  ] as const) {
    if (!on) continue;
    const n: V3 = [0, ny, 0];
    const ids = footprint.map(([x, z]) => g.vertex([x, y, z], n, x / s, z / s));
    for (const [a = 0, b = 0, c = 0] of triangles) g.tri(ids[a] ?? 0, ids[b] ?? 0, ids[c] ?? 0, n);
  }
  return g.build();
}

const _p = new Vector3();
const _n = new Matrix3();

/** A transformed copy (positions by the matrix, normals by its normal matrix). */
export function transformGeometry(data: GeometryData, matrix: Matrix4): GeometryData {
  const positions = new Float32Array(data.positions.length);
  const normals = new Float32Array(data.normals.length);
  _n.getNormalMatrix(matrix);
  for (let i = 0; i < positions.length; i += 3) {
    _p.fromArray(data.positions, i).applyMatrix4(matrix).toArray(positions, i);
    _p.fromArray(data.normals, i).applyMatrix3(_n).normalize().toArray(normals, i);
  }
  return { positions, normals, uvs: data.uvs.slice(), indices: data.indices.slice() };
}

/** One geometry from many (same material): fewer draw calls for static props. */
export function mergeGeometry(parts: readonly GeometryData[]): GeometryData {
  const vertices = parts.reduce((n, p) => n + p.positions.length / 3, 0);
  const indexCount = parts.reduce((n, p) => n + p.indices.length, 0);
  const positions = new Float32Array(vertices * 3);
  const normals = new Float32Array(vertices * 3);
  const uvs = new Float32Array(vertices * 2);
  const indices = vertices > 65535 ? new Uint32Array(indexCount) : new Uint16Array(indexCount);
  let v = 0;
  let k = 0;
  for (const part of parts) {
    positions.set(part.positions, v * 3);
    normals.set(part.normals, v * 3);
    uvs.set(part.uvs, v * 2);
    for (let i = 0; i < part.indices.length; i++) indices[k + i] = (part.indices[i] ?? 0) + v;
    v += part.positions.length / 3;
    k += part.indices.length;
  }
  return { positions, normals, uvs, indices };
}

/** Triangle count. */
export function triangleCount(data: GeometryData): number {
  return data.indices.length / 3;
}
