import type { SurfaceId } from '@content/world/surfaces';
import type { KitBuilder } from './kit-builder';
import { allFaces } from './kit-builder';
import type { KitDims, KitSlot, KitSpecOf, OpeningSpec, V3 } from './kit-types';

/**
 * Walls (P10.1): x from 0 to `width` (plus `extendStart`/`extendEnd`), y from 0 to `height`,
 * centred on z = 0 with the outside face towards −z. Openings are cut on a grid of every opening
 * edge, so faces share all their vertices (no T-junctions to crack); reveals, frames, sills, glass,
 * bars and shutters fill them, and colliders are boxes round them (none in a door's cut).
 */

type ResolvedOpening = {
  readonly spec: OpeningSpec;
  readonly x0: number;
  readonly x1: number;
  readonly y0: number;
  readonly y1: number;
};

/** Breaks within (a, b) of a sorted list. */
const within = (breaks: readonly number[], a: number, b: number): number[] =>
  breaks.filter((v) => v > a + 1e-6 && v < b - 1e-6);

const uniqueSorted = (values: readonly number[]): number[] => {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted.filter((v, i) => i === 0 || v - (sorted[i - 1] ?? 0) > 1e-6);
};

function resolveOpenings(
  spec: KitSpecOf<'wall'>,
  dims: KitDims,
  height: number,
): ResolvedOpening[] {
  const out = (spec.openings ?? []).map((o): ResolvedOpening => {
    const h =
      o.height ??
      (o.kind === 'door'
        ? dims.door.height
        : o.kind === 'window'
          ? dims.window.height
          : dims.shopfront.height);
    const sill = o.sill ?? (o.kind === 'window' ? dims.window.sill : 0);
    return { spec: o, x0: o.x, x1: o.x + o.width, y0: sill, y1: sill + h };
  });
  out.sort((a, b) => a.x0 - b.x0);
  for (const [i, o] of out.entries()) {
    if (o.x1 > spec.width + 1e-6) {
      throw new Error(`[kit] wall opening ${i} runs past the wall's end (${o.x1} > ${spec.width})`);
    }
    if (o.y1 > height + 1e-6) {
      throw new Error(`[kit] wall opening ${i} is taller than the wall (${o.y1} > ${height})`);
    }
    const next = out[i + 1];
    if (next && next.x0 < o.x1 - 1e-6) {
      throw new Error(`[kit] wall openings overlap at x = ${next.x0}`);
    }
  }
  return out;
}

export function buildWall(
  spec: KitSpecOf<'wall'>,
  dims: KitDims,
  surfaces: Readonly<Record<KitSlot, SurfaceId>>,
  b: KitBuilder,
): void {
  const H = spec.height ?? dims.storeyM;
  const t = spec.thickness ?? dims.wallM;
  const zo = -t / 2;
  const zi = t / 2;
  const x0 = -(spec.extendStart ?? 0);
  const x1 = spec.width + (spec.extendEnd ?? 0);
  const outside = spec.outside ?? 'paint';
  const inside = spec.inside ?? 'paint';
  const reveal = dims.exposure.reveal;
  const openings = resolveOpenings(spec, dims, H);
  const xs = uniqueSorted([x0, x1, ...openings.flatMap((o) => [o.x0, o.x1])]);
  const ys = uniqueSorted([0, H, ...openings.flatMap((o) => [o.y0, o.y1])]);
  const holeAt = (x: number, y: number): boolean =>
    openings.some((o) => x > o.x0 && x < o.x1 && y > o.y0 && y < o.y1);

  // Both faces, cell by cell.
  for (let i = 0; i + 1 < xs.length; i++) {
    const a = xs[i] ?? 0;
    const c = xs[i + 1] ?? 0;
    for (let j = 0; j + 1 < ys.length; j++) {
      const lo = ys[j] ?? 0;
      const hi = ys[j + 1] ?? 0;
      if (holeAt((a + c) / 2, (lo + hi) / 2)) continue;
      const rect = (z: number): [V3, V3, V3, V3] => [
        [a, lo, z],
        [c, lo, z],
        [c, hi, z],
        [a, hi, z],
      ];
      b.quad(outside, rect(zo), [0, 0, -1], 1);
      b.quad(inside, rect(zi), [0, 0, 1], 0);
    }
    // The top, split at the same breaks as the faces' top edge.
    if (!holeAt((a + c) / 2, H - 1e-4)) {
      b.quad(
        outside,
        [
          [a, H, zo],
          [c, H, zo],
          [c, H, zi],
          [a, H, zi],
        ],
        [0, 1, 0],
        1,
      );
    }
  }
  // The ends, split at the faces' breaks.
  for (let j = 0; j + 1 < ys.length; j++) {
    const lo = ys[j] ?? 0;
    const hi = ys[j + 1] ?? 0;
    for (const [x, nx] of [
      [x0, -1],
      [x1, 1],
    ] as const) {
      if (holeAt(x - nx * 1e-4, (lo + hi) / 2)) continue;
      b.quad(
        outside,
        [
          [x, lo, zo],
          [x, lo, zi],
          [x, hi, zi],
          [x, hi, zo],
        ],
        [nx, 0, 0],
        reveal,
      );
    }
  }

  // Reveals: jambs split where the faces' edges are.
  for (const o of openings) {
    for (const [x, nx] of [
      [o.x0, 1],
      [o.x1, -1],
    ] as const) {
      const breaks = [o.y0, ...within(ys, o.y0, o.y1), o.y1];
      for (let j = 0; j + 1 < breaks.length; j++) {
        const lo = breaks[j] ?? 0;
        const hi = breaks[j + 1] ?? 0;
        b.quad(
          outside,
          [
            [x, lo, zo],
            [x, lo, zi],
            [x, hi, zi],
            [x, hi, zo],
          ],
          [nx, 0, 0],
          reveal,
        );
      }
    }
    const flat = (y: number, ny: number): void =>
      b.quad(
        outside,
        [
          [o.x0, y, zo],
          [o.x1, y, zo],
          [o.x1, y, zi],
          [o.x0, y, zi],
        ],
        [0, ny, 0],
        reveal,
      );
    if (o.y1 < H - 1e-6) flat(o.y1, -1);
    if (o.y0 > 1e-6) flat(o.y0, 1);
  }

  if (spec.plinth) plinth(spec, dims, openings, t, x0, x1, b);
  for (const o of openings) fill(o, dims, t, b);
  wallColliders(openings, dims, surfaces[outside], H, t, x0, x1, b);
}

/** The stone band at the outside foot, broken by doors and wrapping round corners. */
function plinth(
  spec: KitSpecOf<'wall'>,
  dims: KitDims,
  openings: readonly ResolvedOpening[],
  t: number,
  x0: number,
  x1: number,
  b: KitBuilder,
): void {
  const p = dims.plinthProjectM;
  const h = dims.plinthM;
  const zo = -t / 2;
  // A wall end that is extended or shortened meets another wall: wrap to that corner's outside.
  const start = (spec.extendStart ?? 0) !== 0 ? -t / 2 - p : x0;
  const end = (spec.extendEnd ?? 0) !== 0 ? spec.width + t / 2 + p : x1;
  const cuts = openings.filter((o) => o.y0 < h);
  let from = start;
  for (const segmentEnd of [...cuts.map((o) => o.x0), end]) {
    if (segmentEnd - from > 1e-3) {
      b.box('masonry', [from, 0, zo - p], [segmentEnd, h, zo], { nz: 1, py: 1, nx: 1, px: 1 });
    }
    const cut = cuts.find((o) => o.x0 === segmentEnd);
    if (cut) from = cut.x1;
  }
}

/** Frame, sill, glass, bars and shutters in an opening. */
function fill(o: ResolvedOpening, dims: KitDims, t: number, b: KitBuilder): void {
  const { spec } = o;
  const reveal = dims.exposure.reveal;
  const zf = -t / 2 - dims.frame.projectM;
  const framed = spec.kind !== 'shopfront' && (spec.frame ?? true);
  const fw = framed ? dims.frame.faceM : 0;
  const isDoor = spec.kind === 'door';
  b.opening({
    kind: spec.kind,
    center: [(o.x0 + o.x1) / 2, (o.y0 + o.y1) / 2, 0],
    width: o.x1 - o.x0,
    height: o.y1 - o.y0,
    outward: [0, 0, -1],
    frameM: fw,
  });
  if (spec.kind === 'shopfront') return;
  const zb = zf + dims.frame.depthM;
  // The clear opening inside the frame.
  const cx0 = o.x0 + fw;
  const cx1 = o.x1 - fw;
  const cy0 = isDoor ? o.y0 : o.y0 + fw;
  const cy1 = o.y1 - fw;
  if (framed) {
    const faces = { nz: 1, pz: 0, px: reveal, nx: reveal, py: reveal, ny: reveal };
    b.box('wood', [o.x0, o.y0, zf], [cx0, o.y1, zb], faces);
    b.box('wood', [cx1, o.y0, zf], [o.x1, o.y1, zb], faces);
    const rail = { nz: 1, pz: 0, py: reveal, ny: reveal };
    b.box('wood', [cx0, cy1, zf], [cx1, o.y1, zb], rail);
    if (!isDoor) b.box('wood', [cx0, o.y0, zf], [cx1, cy0, zb], rail);
  }
  if (isDoor) return;

  // The concrete ledge under a window, outside the wall.
  if (o.y0 > dims.sill.heightM) {
    const s = dims.sill;
    b.box(
      'concrete',
      [o.x0 - s.overhangM, o.y0 - s.heightM, -t / 2 - s.projectM],
      [o.x1 + s.overhangM, o.y0, -t / 2],
      { nz: 1, py: 1, ny: reveal, nx: 1, px: 1 },
    );
  }
  // Depths from the frame's front: bars, closed shutters, then the pane.
  if (spec.bars) {
    const { spacingM, sizeM, rails } = dims.bars;
    const zc = zf + 0.02;
    const w = cx1 - cx0;
    const n = Math.max(1, Math.floor(w / spacingM));
    const sides = { nz: 1, pz: 1, px: 1, nx: 1 };
    for (let i = 1; i <= n; i++) {
      const x = cx0 + (w * i) / (n + 1);
      b.box(
        'metal',
        [x - sizeM / 2, cy0, zc - sizeM / 2],
        [x + sizeM / 2, cy1, zc + sizeM / 2],
        sides,
      );
    }
    for (let i = 1; i <= rails; i++) {
      const y = cy0 + ((cy1 - cy0) * i) / (rails + 1);
      b.box('metal', [cx0, y - sizeM, zc - sizeM / 2 - 0.004], [cx1, y + sizeM, zc - sizeM / 2], {
        nz: 1,
        py: 1,
        ny: 1,
      });
    }
  }
  const leaf = dims.shutterLeaf;
  const halfW = (cx1 - cx0) / 2;
  if (spec.shutters === 'closed') {
    const z0 = zf + 0.035;
    const z1 = z0 + leaf.depthM;
    const faces = { ...allFaces(reveal), nz: 1, pz: 0 };
    b.box('wood', [cx0, cy0, z0], [cx0 + halfW - leaf.gapM, cy1, z1], faces);
    b.box('wood', [cx1 - halfW + leaf.gapM, cy0, z0], [cx1, cy1, z1], faces);
  } else if (spec.shutters === 'open') {
    // Folded back flat against the wall either side, just off its face.
    const z1 = -t / 2 - 0.01;
    const z0 = z1 - leaf.depthM;
    b.box('wood', [o.x0 - halfW, cy0, z0], [o.x0 - leaf.gapM, cy1, z1], allFaces(1, ['pz']));
    b.box('wood', [o.x1 + leaf.gapM, cy0, z0], [o.x1 + halfW, cy1, z1], allFaces(1, ['pz']));
  }
  if (spec.glass ?? true) {
    const z = zf + dims.glassInsetM;
    const pane = (zz: number): [V3, V3, V3, V3] => [
      [cx0, cy0, zz],
      [cx1, cy0, zz],
      [cx1, cy1, zz],
      [cx0, cy1, zz],
    ];
    b.quad('glass', pane(z), [0, 0, -1], 1);
    b.quad('glass', pane(z + 0.004), [0, 0, 1], 0);
  }
}

/**
 * Piers between openings at full height, boxes above and below each opening; a window with
 * glass, bars or closed shutters gets a pane box too. Door cuts stay clear.
 */
function wallColliders(
  openings: readonly ResolvedOpening[],
  dims: KitDims,
  surface: SurfaceId,
  H: number,
  t: number,
  x0: number,
  x1: number,
  b: KitBuilder,
): void {
  const zo = -t / 2;
  const zi = t / 2;
  let from = x0;
  for (const o of openings) {
    if (o.x0 - from > 1e-3) b.collider([from, 0, zo], [o.x0, H, zi], surface);
    if (H - o.y1 > 1e-3) b.collider([o.x0, o.y1, zo], [o.x1, H, zi], surface);
    if (o.y0 > 1e-3) b.collider([o.x0, 0, zo], [o.x1, o.y0, zi], surface);
    const s = o.spec;
    const closed =
      s.kind === 'window' && ((s.glass ?? true) || s.bars === true || s.shutters === 'closed');
    if (closed) {
      const zf = zo - dims.frame.projectM;
      b.collider([o.x0, o.y0, zf], [o.x1, o.y1, zf + dims.frame.depthM], 'glass');
    }
    from = o.x1;
  }
  if (x1 - from > 1e-3) b.collider([from, 0, zo], [x1, H, zi], surface);
}
