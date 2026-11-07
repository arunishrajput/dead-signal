import type { GrassTuning } from '@content/tuning/grass';
import { createRng } from '@engine/procgen';
import type { QualitySettings } from '@engine/render/quality';

/**
 * Floats per blade in a pattern: x and z in its cell, rank, and the cell within the patch plus
 * a random value (`q + random`, q = qx + 4 qz; see `levelPattern`).
 */
export const BLADE_STRIDE = 4;
/** Cells per side of the largest patch the packing allows (q < 16). */
const MAX_CELLS_PER_SIDE = 4;

/**
 * One grass cell's blades (P5.5): a jittered grid over the cell, sorted by rank so that every
 * prefix is spread evenly (ranks follow a Bayer order, the bit-reversed Morton index: the first
 * quarter is every other cell both ways, and so on). Every cell in the world shares it, turned
 * and mirrored per cell in the shader, which also thins by these ranks.
 */
export function bladePattern(perSide: number, cellM: number, seed: number): Float32Array {
  const count = perSide * perSide;
  const rng = createRng(seed);
  const bits = Math.ceil(Math.log2(perSide));
  const order = new Float64Array(count);
  const out = new Float32Array(count * BLADE_STRIDE);
  const step = cellM / perSide;
  const rows: number[] = [];
  for (let j = 0; j < perSide; j++) {
    for (let i = 0; i < perSide; i++) {
      const k = j * perSide + i;
      order[k] = bayerIndex(i, j, bits);
      rows.push(k);
      out[k * BLADE_STRIDE] = (i + rng.next()) * step;
      out[k * BLADE_STRIDE + 1] = (j + rng.next()) * step;
      out[k * BLADE_STRIDE + 3] = rng.next();
    }
  }
  rows.sort((a, b) => (order[a] ?? 0) - (order[b] ?? 0));
  const sorted = new Float32Array(count * BLADE_STRIDE);
  rows.forEach((k, rank) => {
    sorted[rank * BLADE_STRIDE] = out[k * BLADE_STRIDE] ?? 0;
    sorted[rank * BLADE_STRIDE + 1] = out[k * BLADE_STRIDE + 1] ?? 0;
    sorted[rank * BLADE_STRIDE + 2] = (rank + 0.5) / count;
    sorted[rank * BLADE_STRIDE + 3] = out[k * BLADE_STRIDE + 3] ?? 0;
  });
  return sorted;
}

/** The Bayer matrix's value at (i, j) for a 2^bits grid: bit-reversed interleaved bits. */
function bayerIndex(i: number, j: number, bits: number): number {
  let v = 0;
  for (let b = 0; b < bits; b++) {
    const x = (i >> b) & 1;
    const y = (j >> b) & 1;
    // Each level orders its 2 × 2 cells (0,0), (1,1), (1,0), (0,1): the first half of any
    // prefix is a checkerboard. The finest level is the most significant.
    v = (v << 2) | (((x ^ y) << 1) | y);
  }
  return v;
}

/**
 * The pattern for a patch of 2^level × 2^level cells: every cell's copy of the cell pattern,
 * merged by rank (ties by cell). A prefix of it is the union of the same prefix in each cell, so
 * a patch drawn whole or as its four children shows the same blades: splitting never pops.
 */
export function levelPattern(cell: Float32Array, level: number): Float32Array {
  const side = 2 ** level;
  if (side > MAX_CELLS_PER_SIDE) throw new Error(`grass patch level ${level} too large`);
  const count = cell.length / BLADE_STRIDE;
  const cells = side * side;
  const out = new Float32Array(cell.length * cells);
  // The cell pattern is sorted by rank already: interleave the cells blade by blade.
  for (let k = 0; k < count; k++) {
    for (let q = 0; q < cells; q++) {
      const src = k * BLADE_STRIDE;
      const dst = (k * cells + q) * BLADE_STRIDE;
      out[dst] = cell[src] ?? 0;
      out[dst + 1] = cell[src + 1] ?? 0;
      out[dst + 2] = cell[src + 2] ?? 0;
      const qx = q % side;
      const qz = Math.floor(q / side);
      out[dst + 3] = qx + MAX_CELLS_PER_SIDE * qz + (cell[src + 3] ?? 0);
    }
  }
  return out;
}

/** Blades per side of a cell for the tuning's density (at least 1). */
export function bladesPerSide(cellM: number, bladesPerM2: number): number {
  return Math.max(1, Math.round(cellM * Math.sqrt(bladesPerM2)));
}

/** The share of blades kept at distance `d` (before the tier's density). */
export function keepAt(d: number, thinning: GrassTuning['thinning']): number {
  if (d <= thinning.fullM) return 1;
  return Math.max(thinning.min, (thinning.fullM / d) ** thinning.falloff);
}

/** How much a kept blade widens to cover for the thinned ones. */
export function widenFor(keep: number, maxWiden: number): number {
  return Math.min(maxWiden, 1 / Math.sqrt(Math.max(keep, 1e-6)));
}

export type PatchSlot = {
  /** 0: one cell; each level up doubles the side. */
  level: number;
  /** Indices on the level's grid: origin = index × cellM × 2^level. */
  ix: number;
  iz: number;
  /** Distance from the point to the patch's nearest point, m. */
  nearestM: number;
};

/**
 * The patches to draw round (x, z) out to `radiusM`: a quadtree from the largest level down, a
 * patch splitting into its four children while it's nearer than its split distance (`splitM`, or
 * `wide.splitM` for a ring that wide), so small patches near the point (tight frustum culling, few
 * unneeded blades) and large ones far out (few draws). Written into `out`, whose slot objects are
 * reused. Returns how many.
 */
export function planPatches(
  x: number,
  z: number,
  radiusM: number,
  patch: GrassTuning['patch'],
  out: PatchSlot[],
): number {
  const top = patch.splitM.length;
  const topM = patch.cellM * 2 ** top;
  const split = patch.wide && radiusM >= patch.wide.fromM ? patch.wide.splitM : patch.splitM;
  let n = 0;
  const visit = (level: number, ix: number, iz: number): void => {
    const size = patch.cellM * 2 ** level;
    const dx = Math.max(ix * size - x, 0, x - (ix + 1) * size);
    const dz = Math.max(iz * size - z, 0, z - (iz + 1) * size);
    const nearestM = Math.hypot(dx, dz);
    if (nearestM >= radiusM) return;
    if (level > 0 && nearestM < (split[level - 1] ?? 0)) {
      for (let c = 0; c < 4; c++) visit(level - 1, ix * 2 + (c & 1), iz * 2 + (c >> 1));
      return;
    }
    const slot = out[n];
    if (slot) {
      slot.level = level;
      slot.ix = ix;
      slot.iz = iz;
      slot.nearestM = nearestM;
    } else {
      out.push({ level, ix, iz, nearestM });
    }
    n++;
  };
  const i0 = Math.floor((x - radiusM) / topM);
  const i1 = Math.floor((x + radiusM) / topM);
  const k0 = Math.floor((z - radiusM) / topM);
  const k1 = Math.floor((z + radiusM) / topM);
  for (let iz = k0; iz <= k1; iz++) {
    for (let ix = i0; ix <= i1; ix++) visit(top, ix, iz);
  }
  return n;
}

/** A blade's shape: `x` across (±½ at the root, tapering), `y` up (0 root … 1 tip). */
export type BladeShape = { readonly positions: Float32Array; readonly indices: Uint16Array };

/** A blade of `segments` stacked quads closed by a tip triangle (1 segment: one triangle). */
export function bladeShape(segments: number): BladeShape {
  const rows = Math.max(1, Math.floor(segments));
  const positions = new Float32Array((rows * 2 + 1) * 3);
  for (let i = 0; i < rows; i++) {
    const t = i / rows;
    const half = 0.5 * (1 - t) ** 0.7;
    positions.set([-half, t, 0, half, t, 0], i * 6);
  }
  positions.set([0, 1, 0], rows * 6);
  const indices: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    const a = i * 2;
    indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const last = (rows - 1) * 2;
  indices.push(last, last + 1, rows * 2);
  return { positions, indices: new Uint16Array(indices) };
}

/** Blades baked into one plain mesh: the shape repeated, each vertex carrying its blade. */
export type BakedBlades = {
  readonly positions: Float32Array;
  readonly blades: Float32Array;
  readonly indices: Uint32Array;
  /** Indices per blade: draw a prefix of `n` blades as the range [0, n × this). */
  readonly indicesPerBlade: number;
};

/**
 * The first `count` blades of a pattern baked with a shape (P5.5): plain geometry rather than
 * instancing, since a GPU runs a tiny instanced mesh's vertices a few at a time per SIMD group,
 * so the cost followed the blade count, not the vertex count.
 */
export function bakeBlades(pattern: Float32Array, count: number, shape: BladeShape): BakedBlades {
  const n = Math.min(count, pattern.length / BLADE_STRIDE);
  const verts = shape.positions.length / 3;
  const per = shape.indices.length;
  const positions = new Float32Array(n * verts * 3);
  const blades = new Float32Array(n * verts * BLADE_STRIDE);
  const indices = new Uint32Array(n * per);
  for (let b = 0; b < n; b++) {
    positions.set(shape.positions, b * verts * 3);
    const blade = pattern.subarray(b * BLADE_STRIDE, (b + 1) * BLADE_STRIDE);
    for (let v = 0; v < verts; v++) blades.set(blade, (b * verts + v) * BLADE_STRIDE);
    for (let i = 0; i < per; i++) indices[b * per + i] = b * verts + (shape.indices[i] ?? 0);
  }
  return { positions, blades, indices, indicesPerBlade: per };
}

/** The ring's radius and density for a tier on a backend (WebGL draws fewer, nearer). */
export function ringFor(
  settings: Pick<QualitySettings, 'vegetation'>,
  webgl: boolean,
  tuning: Pick<GrassTuning, 'webgl'>,
): { radiusM: number; density: number } {
  const { grassRadiusM, density } = settings.vegetation;
  return {
    radiusM: grassRadiusM * (webgl ? tuning.webgl.radius : 1),
    density: density * (webgl ? tuning.webgl.density : 1),
  };
}

/** Extra field round the ring, m: bilinear neighbours and a frame's movement. */
const FIELD_MARGIN_M = 4;

/** Ring-field slots per side for a ring (even, covering the radius plus a margin). */
export function fieldSizeFor(radiusM: number): number {
  return 2 * Math.ceil(radiusM + FIELD_MARGIN_M);
}
