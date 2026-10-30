import type { SurfaceId } from '@content/world/surfaces';
import type { GeometryData } from '@engine/procgen';
import { Matrix3, Matrix4, Quaternion, ShapeUtils, Vector2, Vector3 } from 'three/webgpu';
import type { KitCollider, KitGeometry, KitOpening, KitPiece, KitSlot, V3 } from './kit-types';
import { faceFrame, kitUv } from './kit-uv';

/**
 * Accumulates a kit piece (build-time code: plain arrays, no reuse concerns): flat-shaded faces per
 * surface slot with a per-vertex exposure, collision boxes and openings. Faces wind to face their
 * given normal; UVs are `kitUv` of the piece-frame position.
 */

/** Faces of an axis-aligned box: +x, −x, +y, −y, +z, −z. */
export type BoxFace = 'px' | 'nx' | 'py' | 'ny' | 'pz' | 'nz';
/** Which faces to emit, each with its exposure; faces left out are not built (buried, unseen). */
export type BoxFaces = Partial<Record<BoxFace, number>>;

/** Every face at one exposure. */
export function allFaces(exposure: number, skip: readonly BoxFace[] = []): BoxFaces {
  const out: { [K in BoxFace]?: number } = {};
  for (const f of ['px', 'nx', 'py', 'ny', 'pz', 'nz'] as const) {
    if (!skip.includes(f)) out[f] = exposure;
  }
  return out;
}

type Slot = {
  readonly p: number[];
  readonly n: number[];
  readonly e: number[];
  readonly idx: number[];
  turn: boolean;
};

export type KitBuilder = {
  /** A planar quad: four corners in order round its edge, facing `normal` (unit). */
  quad(slot: KitSlot, corners: readonly [V3, V3, V3, V3], normal: V3, exposure: number): void;
  /** A planar polygon (concave allowed, no holes), facing `normal` (unit). */
  polygon(slot: KitSlot, points: readonly V3[], normal: V3, exposure: number): void;
  /** A box from `min` to `max` (optionally moved by a rigid `matrix`), with the faces listed. */
  box(slot: KitSlot, min: V3, max: V3, faces: BoxFaces, matrix?: Matrix4): void;
  /** Appends existing geometry (its normals, our UVs), optionally moved by a rigid `matrix`. */
  append(slot: KitSlot, data: GeometryData, exposure: number, matrix?: Matrix4): void;
  /** Turns the slot's texture a quarter on this piece. */
  turnUv(slot: KitSlot): void;
  /** A collision box from `min` to `max`, optionally moved by a rigid `matrix`. */
  collider(min: V3, max: V3, surface: SurfaceId, matrix?: Matrix4): void;
  opening(opening: KitOpening): void;
  build(): KitPiece;
};

const _a = new Vector3();
const _b = new Vector3();
const _q = new Quaternion();
const _s = new Vector3();
const _nm = new Matrix3();
const _frame = new Float64Array(6);
const IDENTITY = new Matrix4();

const CORNERS: Readonly<
  Record<BoxFace, readonly [number, V3, readonly (readonly [0 | 1, 0 | 1, 0 | 1])[]]>
> = {
  // [axis, normal, corners as min(0)/max(1) picks per axis, in order round the face]
  px: [
    0,
    [1, 0, 0],
    [
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
      [1, 0, 1],
    ],
  ],
  nx: [
    0,
    [-1, 0, 0],
    [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  ],
  py: [
    1,
    [0, 1, 0],
    [
      [0, 1, 0],
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
    ],
  ],
  ny: [
    1,
    [0, -1, 0],
    [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  ],
  pz: [
    2,
    [0, 0, 1],
    [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  ],
  nz: [
    2,
    [0, 0, -1],
    [
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
      [1, 0, 0],
    ],
  ],
};

export function createKitBuilder(): KitBuilder {
  const slots = new Map<KitSlot, Slot>();
  const colliders: KitCollider[] = [];
  const openings: KitOpening[] = [];
  const slotOf = (slot: KitSlot): Slot => {
    let s = slots.get(slot);
    if (!s) {
      s = { p: [], n: [], e: [], idx: [], turn: false };
      slots.set(slot, s);
    }
    return s;
  };
  const vertex = (s: Slot, p: V3, n: V3, exposure: number): number => {
    s.p.push(p[0], p[1], p[2]);
    s.n.push(n[0], n[1], n[2]);
    s.e.push(exposure);
    return s.e.length - 1;
  };
  const at = (s: Slot, i: number, c: number): number => s.p[i * 3 + c] ?? 0;
  /** Adds a, b, c, swapping the winding if it would face away from `n`. */
  const tri = (s: Slot, a: number, b: number, c: number, n: V3): void => {
    const e1x = at(s, b, 0) - at(s, a, 0);
    const e1y = at(s, b, 1) - at(s, a, 1);
    const e1z = at(s, b, 2) - at(s, a, 2);
    const e2x = at(s, c, 0) - at(s, a, 0);
    const e2y = at(s, c, 1) - at(s, a, 1);
    const e2z = at(s, c, 2) - at(s, a, 2);
    const facing =
      (e1y * e2z - e1z * e2y) * n[0] +
      (e1z * e2x - e1x * e2z) * n[1] +
      (e1x * e2y - e1y * e2x) * n[2];
    if (facing >= 0) s.idx.push(a, b, c);
    else s.idx.push(a, c, b);
  };
  const quad = (slot: KitSlot, corners: readonly [V3, V3, V3, V3], n: V3, exposure: number) => {
    const s = slotOf(slot);
    const [a, b, c, d] = corners.map((p) => vertex(s, p, n, exposure)) as [
      number,
      number,
      number,
      number,
    ];
    tri(s, a, b, c, n);
    tri(s, a, c, d, n);
  };
  const transformed = (p: V3, m: Matrix4): V3 => {
    _a.set(p[0], p[1], p[2]).applyMatrix4(m);
    return [_a.x, _a.y, _a.z];
  };
  const turnedNormal = (n: V3, m: Matrix4): V3 => {
    _nm.getNormalMatrix(m);
    _b.set(n[0], n[1], n[2]).applyMatrix3(_nm).normalize();
    return [_b.x, _b.y, _b.z];
  };

  return {
    quad,
    polygon(slot, points, n, exposure) {
      faceFrame(n[0], n[1], n[2], _frame);
      const flat = points.map(
        (p) =>
          new Vector2(
            p[0] * (_frame[0] ?? 0) + p[1] * (_frame[1] ?? 0) + p[2] * (_frame[2] ?? 0),
            p[0] * (_frame[3] ?? 0) + p[1] * (_frame[4] ?? 0) + p[2] * (_frame[5] ?? 0),
          ),
      );
      const s = slotOf(slot);
      const ids = points.map((p) => vertex(s, p, n, exposure));
      for (const [a = 0, b = 0, c = 0] of ShapeUtils.triangulateShape(flat, [])) {
        // Earcut can join collinear vertices (a stair's inner corners) into slivers: drop them.
        const pa = flat[a];
        const pb = flat[b];
        const pc = flat[c];
        if (!pa || !pb || !pc) continue;
        const area2 = (pb.x - pa.x) * (pc.y - pa.y) - (pb.y - pa.y) * (pc.x - pa.x);
        if (Math.abs(area2) < 1e-7) continue;
        tri(s, ids[a] ?? 0, ids[b] ?? 0, ids[c] ?? 0, n);
      }
    },
    box(slot, min, max, faces, matrix) {
      const m = matrix ?? IDENTITY;
      for (const [face, exposure] of Object.entries(faces) as [BoxFace, number][]) {
        const [, normal, picks] = CORNERS[face];
        const corners = picks.map(
          ([i, j, k]): V3 => [i ? max[0] : min[0], j ? max[1] : min[1], k ? max[2] : min[2]],
        );
        quad(
          slot,
          corners.map((c) => transformed(c, m)) as unknown as [V3, V3, V3, V3],
          turnedNormal(normal, m),
          exposure,
        );
      }
    },
    append(slot, data, exposure, matrix) {
      const m = matrix ?? IDENTITY;
      const s = slotOf(slot);
      const base = s.e.length;
      for (let i = 0; i < data.positions.length; i += 3) {
        const p = transformed(
          [data.positions[i] ?? 0, data.positions[i + 1] ?? 0, data.positions[i + 2] ?? 0],
          m,
        );
        const n = turnedNormal(
          [data.normals[i] ?? 0, data.normals[i + 1] ?? 0, data.normals[i + 2] ?? 0],
          m,
        );
        vertex(s, p, n, exposure);
      }
      for (const i of data.indices) s.idx.push(base + i);
    },
    turnUv(slot) {
      slotOf(slot).turn = true;
    },
    collider(min, max, surface, matrix) {
      const center: V3 = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
      const half: V3 = [(max[0] - min[0]) / 2, (max[1] - min[1]) / 2, (max[2] - min[2]) / 2];
      if (!matrix) {
        colliders.push({ center, half, surface });
        return;
      }
      matrix.decompose(_b, _q, _s);
      const rotated = Math.abs(_q.w) < 1 - 1e-9;
      colliders.push({
        center: transformed(center, matrix),
        half,
        surface,
        ...(rotated ? { rotation: [_q.x, _q.y, _q.z, _q.w] as const } : {}),
      });
    },
    opening(o) {
      openings.push(o);
    },
    build() {
      const parts: Partial<Record<KitSlot, KitGeometry>> = {};
      for (const [slot, s] of slots) {
        if (s.idx.length === 0) continue;
        const count = s.e.length;
        const positions = new Float32Array(s.p);
        const normals = new Float32Array(s.n);
        const uvs = new Float32Array(count * 2);
        for (let i = 0; i < count; i++) {
          kitUv(
            s.p[i * 3] ?? 0,
            s.p[i * 3 + 1] ?? 0,
            s.p[i * 3 + 2] ?? 0,
            s.n[i * 3] ?? 0,
            s.n[i * 3 + 1] ?? 0,
            s.n[i * 3 + 2] ?? 0,
            s.turn,
            uvs,
            i * 2,
          );
        }
        parts[slot] = {
          positions,
          normals,
          uvs,
          indices: count > 65535 ? new Uint32Array(s.idx) : new Uint16Array(s.idx),
          exposure: new Float32Array(s.e),
          ...(s.turn ? { uvTurn: true } : {}),
        };
      }
      return { parts, colliders, openings };
    },
  };
}

/** Triangles in a piece, over every slot. */
export function pieceTriangles(piece: KitPiece): number {
  let n = 0;
  for (const g of Object.values(piece.parts)) n += g.indices.length / 3;
  return n;
}
