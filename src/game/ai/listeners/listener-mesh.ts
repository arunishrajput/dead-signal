import type { ListenersTuning } from '@content/tuning/listeners';
import { BufferAttribute, BufferGeometry } from 'three/webgpu';

/**
 * A Listener's body (P14.6, GDD §8.4, §13): one procedural, low-poly silhouette, gaunt, the
 * shoulders slumped under a ragged shawl, the head bowed. Standing, facing +z, the feet at the
 * origin. Every vertex carries its `part` (`PART`), which the material poses by: seated, the
 * thighs swing up about the knees and the body above drops onto them; lying, the whole body
 * turns onto its back; the head turns about the neck toward a radio (`listener-material.ts`). So
 * one mesh draws every pose, and one draw call draws them all.
 */
export const PART = { body: 0, thigh: 1, shin: 2, head: 3 } as const;

export type ListenerDetail = 'near' | 'far';

/** Ring counts per detail: the near body, the far one (a few dozen triangles). */
const DETAIL = {
  near: { torso: 8, shawl: 10, leg: 6, arm: 5, headLat: 5, headLong: 8, feet: true, arms: true },
  far: { torso: 4, shawl: 6, leg: 3, arm: 3, headLat: 3, headLong: 4, feet: false, arms: false },
} as const;

export type ListenerMeshData = {
  readonly positions: Float32Array;
  readonly parts: Float32Array;
  readonly indices: Uint16Array;
};

type Builder = { p: number[]; part: number[]; idx: number[] };

/** A deterministic 0–1 hash of an integer (the hems' tatters). */
function hash(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}

/**
 * A ring of `segs` vertices round (cx, cy, cz), radii rx (x) and rz (z), counter-clockwise from
 * above as `bridge` expects; `ragged` lowers alternate vertices (a tattered hem). Returns its first
 * vertex.
 */
function ring(
  b: Builder,
  c: readonly [number, number, number],
  rx: number,
  rz: number,
  segs: number,
  part: number,
  ragged = 0,
): number {
  const start = b.p.length / 3;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const drop = ragged > 0 ? ragged * (i % 2 === 0 ? 0.35 + 0.65 * hash(start + i) : 0) : 0;
    const flare = ragged > 0 ? 1 + 0.12 * hash(start + i + 17) : 1;
    b.p.push(c[0] + Math.cos(a) * rx * flare, c[1] - drop, c[2] + Math.sin(a) * rz * flare);
    b.part.push(part);
  }
  return start;
}

/** Side triangles between two rings of `segs` (outward faces: `a` below `b`). */
function bridge(b: Builder, a: number, c: number, segs: number): void {
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    b.idx.push(a + i, c + i, a + j, a + j, c + i, c + j);
  }
}

/** A fan closing a ring at `center`: facing down (`down`) or up. */
function cap(
  b: Builder,
  r: number,
  segs: number,
  center: readonly [number, number, number],
  part: number,
  down: boolean,
): void {
  const c = b.p.length / 3;
  b.p.push(center[0], center[1], center[2]);
  b.part.push(part);
  for (let i = 0; i < segs; i++) {
    const j = (i + 1) % segs;
    if (down) b.idx.push(c, r + i, r + j);
    else b.idx.push(c, r + j, r + i);
  }
}

type RingSpec = readonly [y: number, z: number, rx: number, rz: number, part: number];

/** A tube through rings (bottom up), capped at both ends unless told otherwise. */
function tube(
  b: Builder,
  x: number,
  rings: readonly RingSpec[],
  segs: number,
  o: { bottom?: boolean; top?: boolean; ragged?: number } = {},
): void {
  const starts = rings.map(([y, z, rx, rz, part], i) =>
    ring(b, [x, y, z], rx, rz, segs, part, i === 0 ? (o.ragged ?? 0) : 0),
  );
  for (let i = 0; i + 1 < starts.length; i++) {
    bridge(b, starts[i] ?? 0, starts[i + 1] ?? 0, segs);
  }
  const first = rings[0];
  const last = rings[rings.length - 1];
  if (first && o.bottom !== false)
    cap(b, starts[0] ?? 0, segs, [x, first[0], first[1]], first[4], true);
  if (last && o.top !== false) {
    cap(b, starts[starts.length - 1] ?? 0, segs, [x, last[0], last[1]], last[4], false);
  }
}

/** An axis-aligned box (a foot): 8 corners, 12 outward triangles. */
function box(b: Builder, min: readonly number[], max: readonly number[], part: number): void {
  const s = b.p.length / 3;
  for (let k = 0; k < 8; k++) {
    b.p.push(k & 1 ? (max[0] ?? 0) : (min[0] ?? 0));
    b.p.push(k & 2 ? (max[1] ?? 0) : (min[1] ?? 0));
    b.p.push(k & 4 ? (max[2] ?? 0) : (min[2] ?? 0));
    b.part.push(part);
  }
  // Faces −x, +x, −y, +y, −z, +z (corner bits: 1 = x, 2 = y, 4 = z), counter-clockwise outside.
  const faces = [
    [0, 4, 6, 2],
    [1, 3, 7, 5],
    [0, 1, 5, 4],
    [2, 6, 7, 3],
    [0, 2, 3, 1],
    [4, 5, 7, 6],
  ];
  for (const [a, c, d, e] of faces) {
    b.idx.push(s + (a ?? 0), s + (c ?? 0), s + (d ?? 0), s + (a ?? 0), s + (d ?? 0), s + (e ?? 0));
  }
}

/** Builds the body's vertices (positions, parts) and triangles at a detail. */
export function buildListenerMesh(
  detail: ListenerDetail,
  body: ListenersTuning['body'],
): ListenerMeshData {
  const d = DETAIL[detail];
  const b: Builder = { p: [], part: [], idx: [] };
  const H = body.hipM;
  const K = body.kneeM;
  const { body: BODY, thigh: THIGH, shin: SHIN, head: HEAD } = PART;

  // Legs: the shins up to the knee, the thighs from the knee into the hips (a ring each side of
  // the knee, so the bend opens no hole the kurta's hem doesn't cover).
  for (const side of [-1, 1]) {
    const x = side * 0.085;
    tube(
      b,
      x,
      [
        [0.04, 0.01, 0.038, 0.04, SHIN],
        [0.3, 0, 0.05, 0.055, SHIN],
        [K, 0, 0.048, 0.05, SHIN],
      ],
      d.leg,
      { top: false },
    );
    tube(
      b,
      x,
      [
        [K - 0.02, 0, 0.052, 0.055, THIGH],
        [K + 0.2, -0.005, 0.068, 0.07, THIGH],
        [H + 0.02, -0.01, 0.08, 0.085, THIGH],
      ],
      d.leg,
      { bottom: false },
    );
    if (d.feet) box(b, [x - 0.04, 0, -0.05], [x + 0.04, 0.07, 0.19], SHIN);
  }

  // The torso in a long kurta, its hem ragged over the thighs; gaunt at the waist, the chest
  // caved, the shoulders dropped and forward.
  tube(
    b,
    0,
    [
      [H - 0.11, 0.0, 0.175, 0.125, BODY],
      [H, 0.0, 0.16, 0.11, BODY],
      [H + 0.16, 0.0, 0.13, 0.09, BODY],
      [H + 0.34, 0.01, 0.155, 0.1, BODY],
      [body.neckM - 0.09, 0.035, 0.185, 0.095, BODY],
      [body.neckM - 0.02, body.neckForwardM, 0.06, 0.055, BODY],
    ],
    d.torso,
    { ragged: 0.09 },
  );

  // The shawl over the shoulders, its tattered edge at the elbows.
  tube(
    b,
    0,
    [
      [body.neckM - 0.36, 0.0, 0.24, 0.17, BODY],
      [body.neckM - 0.12, 0.03, 0.225, 0.14, BODY],
      [body.neckM - 0.01, body.neckForwardM - 0.005, 0.1, 0.085, BODY],
    ],
    d.shawl,
    { bottom: false, top: false, ragged: 0.12 },
  );

  // Arms hanging limp a little forward, under the shawl (far off, the shawl's outline is enough).
  for (const side of d.arms ? [-1, 1] : []) {
    const x = side * 0.205;
    tube(
      b,
      x,
      [
        [H - 0.1, 0.07, 0.03, 0.032, BODY],
        [H + 0.2, 0.04, 0.038, 0.04, BODY],
        [body.neckM - 0.1, 0.03, 0.045, 0.05, BODY],
      ],
      d.arm,
    );
  }

  // The head under a draped cloth, bowed forward from the neck.
  const bow = (24 * Math.PI) / 180;
  const neckY = body.neckM;
  const neckZ = body.neckForwardM;
  const headStart = b.p.length / 3;
  const rx = 0.088;
  const ry = 0.118;
  const rz = 0.104;
  const cy = neckY + 0.1;
  const cz = neckZ + 0.005;
  const rings: number[] = [];
  for (let k = 1; k < d.headLat; k++) {
    const lat = -Math.PI / 2 + (k / d.headLat) * Math.PI;
    const r = Math.cos(lat);
    rings.push(ring(b, [0, cy + Math.sin(lat) * ry, cz], rx * r, rz * r, d.headLong, HEAD));
  }
  for (let k = 0; k + 1 < rings.length; k++)
    bridge(b, rings[k] ?? 0, rings[k + 1] ?? 0, d.headLong);
  cap(b, rings[0] ?? 0, d.headLong, [0, cy - ry, cz], HEAD, true);
  cap(b, rings[rings.length - 1] ?? 0, d.headLong, [0, cy + ry, cz - 0.01], HEAD, false);
  // Bow it: turn about the neck's pivot so the face goes down and forward (+y toward +z).
  const c = Math.cos(bow);
  const s = Math.sin(bow);
  for (let v = headStart; v < b.p.length / 3; v++) {
    const y = (b.p[v * 3 + 1] ?? 0) - neckY;
    const z = (b.p[v * 3 + 2] ?? 0) - neckZ;
    b.p[v * 3 + 1] = neckY + y * c - z * s;
    b.p[v * 3 + 2] = neckZ + y * s + z * c;
  }

  return {
    positions: new Float32Array(b.p),
    parts: new Float32Array(b.part),
    indices: new Uint16Array(b.idx),
  };
}

/** The body as a geometry (positions, smooth normals, parts): instance it over its attributes. */
export function listenerGeometry(data: ListenerMeshData): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(data.positions, 3));
  g.setAttribute('part', new BufferAttribute(data.parts, 1));
  g.setIndex(new BufferAttribute(data.indices, 1));
  g.computeVertexNormals();
  return g;
}
