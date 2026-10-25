/**
 * Procedural trees (P5.3): a trunk, branches and alpha-tested foliage cards from a plain-data
 * recipe, at two levels of detail. Pure and deterministic (the recipe and a seed), so the same
 * tree builds in a worker, on the main thread and in tests.
 *
 * - **Trunk:** a tapered tube along a gently bent spine, flared at the foot, capped with a cone.
 *   UVs are world-scale: u around the bark in metres, v up it.
 * - **Branches:** tapered tubes leaving the trunk on a golden-angle spiral, their length shaped by
 *   the crown (`cone`: longest low down, a deodar; `round`: longest mid-crown, an oak; `top`: only
 *   in the top of the tree, a chir pine), pitched and drooping towards the tip.
 * - **Foliage:** cards along the outer part of each branch (`spray`: flat, following the branch;
 *   `tuft`: crossed pairs at the tips; `cluster`: turned every which way). Card normals bend
 *   towards the crown's outside (soft, volumetric lighting) and each card samples one cell of a
 *   foliage atlas.
 * - **Sway weights** (`sway`, per vertex): 0 on the trunk, growing along branches to 1 at the
 *   card tips: how much a vertex flutters (`engine/render/tsl/sway.ts`). The stem's bend comes
 *   from the height (y / height) in the shader.
 */
import type { Rng } from './rng';
import { createRng } from './rng';

export type TreeCrownShape = 'cone' | 'round' | 'top';
export type TreeFoliageLayout = 'spray' | 'tuft' | 'cluster';

/** Per-LOD values: [LOD0, LOD1]. */
type PerLod<T> = readonly [T, T];

export type TreeRecipe = {
  readonly heightM: number;
  readonly trunk: {
    readonly baseRadiusM: number;
    readonly topRadiusM: number;
    /** Extra radius at the foot, as a fraction of the base radius (fades out over 1.5 m). */
    readonly flare: number;
    /** How far the top leans off vertical, and how much the spine wanders, m. */
    readonly leanM: number;
    readonly wobbleM: number;
    readonly radialSegments: PerLod<number>;
    readonly ringSpacingM: PerLod<number>;
  };
  readonly crown: {
    readonly shape: TreeCrownShape;
    /** Branches start at this fraction of the height. */
    readonly baseFrac: number;
    /** The longest branch, m. */
    readonly radiusM: number;
  };
  readonly branches: {
    readonly count: PerLod<number>;
    /** Pitch from horizontal at the base of the crown and at its top, degrees (up positive). */
    readonly pitchDeg: readonly [number, number];
    /** How far a tip drops, as a fraction of the branch length. */
    readonly droop: number;
    /** Branch radius at the trunk, as a fraction of the trunk's radius there. */
    readonly radiusFrac: number;
    readonly radialSegments: PerLod<number>;
    /** Random variation of length and angles (0–1). */
    readonly jitter: number;
  };
  readonly foliage: {
    readonly layout: TreeFoliageLayout;
    readonly cardsPerBranch: PerLod<number>;
    readonly cardSizeM: PerLod<number>;
    /** Cards cover the outer part of a branch, from this fraction of its length to the tip. */
    readonly fromFrac: number;
    /** Random tilt of the cards, degrees. */
    readonly tiltDeg: number;
    /** How much card normals bend towards the crown's outside (0 flat cards … 1 a sphere). */
    readonly roundNormals: number;
    /** Which cell of the atlas (cells side by side along u). */
    readonly atlasCell: number;
    readonly atlasCells: number;
  };
};

/** One part of a tree: typed arrays ready for a BufferGeometry, plus per-vertex sway weights. */
export type TreeMesh = {
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly sway: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
};

export type TreeModel = {
  readonly bark: TreeMesh;
  readonly foliage: TreeMesh;
  readonly heightM: number;
  /** Widest reach of branches and cards from the trunk's axis, m. */
  readonly crownRadiusM: number;
  /** The trunk's radius at the foot (without flare), m. */
  readonly trunkRadiusM: number;
  readonly triangles: number;
};

type V3 = [number, number, number];

function createMeshBuilder() {
  const p: number[] = [];
  const n: number[] = [];
  const t: number[] = [];
  const w: number[] = [];
  const idx: number[] = [];
  return {
    vertex(pos: V3, normal: V3, u: number, v: number, sway: number): number {
      p.push(pos[0], pos[1], pos[2]);
      n.push(normal[0], normal[1], normal[2]);
      t.push(u, v);
      w.push(sway);
      return p.length / 3 - 1;
    },
    tri(a: number, b: number, c: number): void {
      idx.push(a, b, c);
    },
    get triangles() {
      return idx.length / 3;
    },
    build(): TreeMesh {
      const count = p.length / 3;
      return {
        positions: new Float32Array(p),
        normals: new Float32Array(n),
        uvs: new Float32Array(t),
        sway: new Float32Array(w),
        indices: count < 65_536 ? new Uint16Array(idx) : new Uint32Array(idx),
      };
    },
  };
}

type MeshBuilder = ReturnType<typeof createMeshBuilder>;

const normalize = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * A tapered tube through `spine` points (radius per point), `segments` around; its last ring
 * closes in a point. `sway` per spine point. UVs: metres around, metres along.
 */
function tube(
  b: MeshBuilder,
  spine: readonly V3[],
  radii: readonly number[],
  segments: number,
  sway: readonly number[],
): void {
  const rings: number[][] = [];
  let along = 0;
  for (let i = 0; i < spine.length; i++) {
    const c = spine[i] ?? [0, 0, 0];
    const prev = spine[Math.max(0, i - 1)] ?? c;
    const next = spine[Math.min(spine.length - 1, i + 1)] ?? c;
    if (i > 0) along += Math.hypot(c[0] - prev[0], c[1] - prev[1], c[2] - prev[2]);
    const dir = normalize([next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]]);
    // A frame round the direction: any vector not parallel to it.
    const ref: V3 = Math.abs(dir[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const side = normalize(cross(dir, ref));
    const up = normalize(cross(side, dir));
    const r = radii[i] ?? 0;
    const ring: number[] = [];
    for (let k = 0; k <= segments; k++) {
      const a = (k / segments) * Math.PI * 2;
      const nx = side[0] * Math.cos(a) + up[0] * Math.sin(a);
      const ny = side[1] * Math.cos(a) + up[1] * Math.sin(a);
      const nz = side[2] * Math.cos(a) + up[2] * Math.sin(a);
      ring.push(
        b.vertex(
          [c[0] + nx * r, c[1] + ny * r, c[2] + nz * r],
          [nx, ny, nz],
          (k / segments) * Math.PI * 2 * Math.max(r, 0.05),
          along,
          sway[i] ?? 0,
        ),
      );
    }
    rings.push(ring);
  }
  for (let i = 0; i < rings.length - 1; i++) {
    const r0 = rings[i] ?? [];
    const r1 = rings[i + 1] ?? [];
    for (let k = 0; k < segments; k++) {
      const a = r0[k] ?? 0;
      const bb = r0[k + 1] ?? 0;
      const c = r1[k] ?? 0;
      const d = r1[k + 1] ?? 0;
      b.tri(a, c, bb);
      b.tri(bb, c, d);
    }
  }
}

function crownLength(shape: TreeCrownShape, t: number): number {
  // t: 0 at the crown's base, 1 at the top.
  if (shape === 'cone') return 0.15 + 0.85 * (1 - t) ** 0.9;
  if (shape === 'round')
    return 0.25 + 0.75 * Math.sin(Math.PI * Math.min(1, 0.15 + t * 0.85)) ** 0.6;
  // 'top': an umbrella, widest a third of the way down from the top.
  return 0.3 + 0.7 * Math.sin(Math.PI * Math.min(1, 0.25 + t * 0.75)) ** 0.8;
}

export function buildTree(recipe: TreeRecipe, lod: 0 | 1, seed: string | number): TreeModel {
  const rng: Rng = createRng('tree', seed);
  const bark = createMeshBuilder();
  const foliage = createMeshBuilder();
  const H = recipe.heightM;
  const tr = recipe.trunk;

  // The spine: a lean plus a low wobble.
  const leanA = rng.next() * Math.PI * 2;
  const wobbleA = rng.next() * Math.PI * 2;
  const spineAt = (y: number): V3 => {
    const f = y / H;
    const lean = tr.leanM * f * f;
    const wobble = tr.wobbleM * Math.sin(f * Math.PI * 2.3 + wobbleA) * f;
    return [
      Math.cos(leanA) * lean + Math.cos(wobbleA) * wobble,
      y,
      Math.sin(leanA) * lean + Math.sin(wobbleA) * wobble,
    ];
  };
  const trunkRadius = (y: number): number => {
    const f = y / H;
    const r = tr.baseRadiusM + (tr.topRadiusM - tr.baseRadiusM) * f;
    const foot = Math.max(0, 1 - y / 1.5);
    return r * (1 + tr.flare * foot * foot);
  };
  const rings = Math.max(3, Math.ceil(H / tr.ringSpacingM[lod]));
  const spine: V3[] = [];
  const radii: number[] = [];
  const sway: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const y = (i / rings) * H;
    spine.push(spineAt(y));
    radii.push(i === rings ? 0 : trunkRadius(y));
    sway.push(0);
  }
  // Start a little under the ground so slopes don't show the cut.
  const foot = spine[0];
  if (foot) foot[1] = -0.3;
  tube(bark, spine, radii, tr.radialSegments[lod], sway);

  // Branches on a golden-angle spiral up the crown.
  const br = recipe.branches;
  const fo = recipe.foliage;
  const count = br.count[lod];
  const golden = Math.PI * (3 - Math.sqrt(5));
  const crownBase = recipe.crown.baseFrac * H;
  let reach = 0;
  const cardSize = fo.cardSizeM[lod];
  const cellW = 1 / fo.atlasCells;
  const card = (center: V3, axisU: V3, axisV: V3, sway0: number, outward: V3, crownC: V3): void => {
    // Normal: the card's own, bent towards the crown's outside.
    const own = normalize(cross(axisU, axisV));
    const out = normalize([center[0] - crownC[0], center[1] - crownC[1], center[2] - crownC[2]]);
    const k = fo.roundNormals;
    const facing = own[0] * outward[0] + own[1] * outward[1] + own[2] * outward[2] < 0 ? -1 : 1;
    const nrm = normalize([
      own[0] * facing * (1 - k) + out[0] * k,
      own[1] * facing * (1 - k) + out[1] * k,
      own[2] * facing * (1 - k) + out[2] * k,
    ]);
    const corner = (su: number, sv: number): V3 => [
      center[0] + axisU[0] * su + axisV[0] * sv,
      center[1] + axisU[1] * su + axisV[1] * sv,
      center[2] + axisU[2] * su + axisV[2] * sv,
    ];
    const u0 = fo.atlasCell * cellW;
    const ids = [
      foliage.vertex(corner(-0.5, 0), nrm, u0, 0, sway0),
      foliage.vertex(corner(0.5, 0), nrm, u0 + cellW, 0, sway0),
      foliage.vertex(corner(0.5, 1), nrm, u0 + cellW, 1, 1),
      foliage.vertex(corner(-0.5, 1), nrm, u0, 1, 1),
    ];
    const [a = 0, b2 = 0, c = 0, d = 0] = ids;
    foliage.tri(a, b2, c);
    foliage.tri(a, c, d);
    for (const pt of [corner(-0.5, 1), corner(0.5, 1)]) {
      reach = Math.max(reach, Math.hypot(pt[0], pt[2]));
    }
  };
  const tilt = (fo.tiltDeg * Math.PI) / 180;

  for (let i = 0; i < count; i++) {
    const t = count > 1 ? i / (count - 1) : 0.5;
    const y = crownBase + (H * 0.97 - crownBase) * (t + (rng.next() - 0.5) * br.jitter * 0.08);
    const azimuth = i * golden + (rng.next() - 0.5) * br.jitter;
    const length =
      recipe.crown.radiusM *
      crownLength(recipe.crown.shape, t) *
      (1 + (rng.next() - 0.5) * br.jitter);
    const pitch =
      ((br.pitchDeg[0] +
        (br.pitchDeg[1] - br.pitchDeg[0]) * t +
        (rng.next() - 0.5) * 20 * br.jitter) *
        Math.PI) /
      180;
    const start = spineAt(y);
    const dirH: V3 = [Math.cos(azimuth), 0, Math.sin(azimuth)];
    // The branch spine: out and up by the pitch, the tip dropping by the droop.
    const steps = 3;
    const bSpine: V3[] = [];
    const bRadii: number[] = [];
    const bSway: number[] = [];
    const r0 = trunkRadius(y) * br.radiusFrac;
    for (let s = 0; s <= steps; s++) {
      const f = s / steps;
      const out = length * f;
      const rise = Math.sin(pitch) * out - br.droop * length * f * f;
      bSpine.push([
        start[0] + dirH[0] * Math.cos(pitch) * out,
        start[1] + rise,
        start[2] + dirH[2] * Math.cos(pitch) * out,
      ]);
      bRadii.push(s === steps ? 0 : r0 * (1 - f * 0.85));
      bSway.push(0.35 * f);
    }
    tube(bark, bSpine, bRadii, br.radialSegments[lod], bSway);

    // Cards along the outer part of the branch.
    const crownC: V3 = [start[0], y, start[2]];
    const cards = fo.cardsPerBranch[lod];
    for (let c = 0; c < cards; c++) {
      const f = fo.fromFrac + (1 - fo.fromFrac) * ((c + rng.next() * 0.8) / cards);
      const out = length * f;
      const rise = Math.sin(pitch) * out - br.droop * length * f * f;
      const at: V3 = [
        start[0] + dirH[0] * Math.cos(pitch) * out,
        start[1] + rise,
        start[2] + dirH[2] * Math.cos(pitch) * out,
      ];
      // The branch's direction here (with droop).
      const slope = Math.sin(pitch) - 2 * br.droop * f;
      const along = normalize([dirH[0] * Math.cos(pitch), slope, dirH[2] * Math.cos(pitch)]);
      const side = normalize(cross(along, [0, 1, 0]));
      const size = cardSize * (0.75 + rng.next() * 0.5);
      const sway0 = 0.3 + 0.4 * f;
      if (fo.layout === 'spray') {
        // A flat spray following the branch, rolled a little.
        const roll = (rng.next() - 0.5) * tilt;
        const u: V3 = normalize([
          side[0] * Math.cos(roll),
          Math.sin(roll),
          side[2] * Math.cos(roll),
        ]);
        const start2: V3 = [
          at[0] - along[0] * size * 0.3,
          at[1] - along[1] * size * 0.3,
          at[2] - along[2] * size * 0.3,
        ];
        card(
          start2,
          [u[0] * size, u[1] * size, u[2] * size],
          [along[0] * size, along[1] * size, along[2] * size],
          sway0,
          [0, 1, 0],
          crownC,
        );
      } else if (fo.layout === 'tuft') {
        // Two crossed cards bursting from the twig, pointing outwards and up.
        const up: V3 = normalize([along[0] * 0.6, 0.8 + (rng.next() - 0.5) * tilt, along[2] * 0.6]);
        const spin = rng.next() * Math.PI;
        for (let k = 0; k < 2; k++) {
          const a = spin + (k * Math.PI) / 2;
          const sideK = normalize(cross(up, [Math.cos(a), 0, Math.sin(a)]));
          const base: V3 = [
            at[0] - up[0] * size * 0.35,
            at[1] - up[1] * size * 0.35,
            at[2] - up[2] * size * 0.35,
          ];
          card(
            base,
            [sideK[0] * size, sideK[1] * size, sideK[2] * size],
            [up[0] * size, up[1] * size, up[2] * size],
            sway0,
            along,
            crownC,
          );
        }
      } else {
        // A leaf cluster turned at random round the twig.
        const yaw = rng.next() * Math.PI * 2;
        const pitchC = (rng.next() - 0.3) * tilt;
        const v: V3 = normalize([
          Math.cos(yaw) * Math.cos(pitchC),
          Math.sin(pitchC) + 0.3,
          Math.sin(yaw) * Math.cos(pitchC),
        ]);
        const u = normalize(cross(v, [0, 1, 0]));
        const base: V3 = [
          at[0] - v[0] * size * 0.5,
          at[1] - v[1] * size * 0.5,
          at[2] - v[2] * size * 0.5,
        ];
        card(
          base,
          [u[0] * size, u[1] * size, u[2] * size],
          [v[0] * size, v[1] * size, v[2] * size],
          sway0,
          v,
          crownC,
        );
      }
    }
  }

  return {
    bark: bark.build(),
    foliage: foliage.build(),
    heightM: H,
    crownRadiusM: reach,
    trunkRadiusM: tr.baseRadiusM,
    triangles: bark.triangles + foliage.triangles,
  };
}
