/**
 * Procedural undergrowth (P5.4): alpha-tested cards from a plain-data recipe, like the trees'
 * foliage (`tree.ts`), at two levels of detail. `fronds` arch out from the root as bent strips (a
 * fern); `dome` scatters leaf cards over a low dome (a bush). Normals bend towards the plant's
 * outside; the `sway` weight grows from 0 at the root to 1 at the tips. Pure and deterministic.
 */
import type { Rng } from './rng';
import { createRng } from './rng';
import type { TreeMesh } from './tree';

type PerLod<T> = readonly [T, T];

export type PlantRecipe = {
  readonly kind: 'fronds' | 'dome';
  /** Fronds or leaf cards per LOD. */
  readonly cards: PerLod<number>;
  /** Frond length or card size, m (each varies ±25%). */
  readonly sizeM: PerLod<number>;
  /** A frond's width as a fraction of its length. */
  readonly widthFrac: number;
  /** Fronds: how far the tip droops (0 straight … 1 back to the ground). Dome: its height, m. */
  readonly arch: number;
  /** Dome: its radius, m. */
  readonly radiusM: number;
  /** Fronds: the bends along each strip per LOD. */
  readonly segments: PerLod<number>;
  readonly roundNormals: number;
  readonly atlasCell: number;
  readonly atlasCells: number;
};

export type PlantModel = {
  readonly foliage: TreeMesh;
  readonly heightM: number;
  readonly radiusM: number;
  readonly triangles: number;
};

type V3 = [number, number, number];
const norm = (v: V3): V3 => {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};

export function buildPlant(recipe: PlantRecipe, lod: 0 | 1, seed: string | number): PlantModel {
  const rng: Rng = createRng('plant', seed);
  const p: number[] = [];
  const n: number[] = [];
  const t: number[] = [];
  const w: number[] = [];
  const idx: number[] = [];
  const cellW = 1 / recipe.atlasCells;
  const u0 = recipe.atlasCell * cellW;
  let height = 0;
  let radius = 0;
  const vertex = (pos: V3, normal: V3, u: number, v: number, sway: number): number => {
    p.push(pos[0], pos[1], pos[2]);
    n.push(normal[0], normal[1], normal[2]);
    t.push(u0 + u * cellW, v);
    w.push(sway);
    height = Math.max(height, pos[1]);
    radius = Math.max(radius, Math.hypot(pos[0], pos[2]));
    return p.length / 3 - 1;
  };
  /** A normal between the card's own (`own`) and the plant's outside at `pos` (from `centre`). */
  const rounded = (own: V3, pos: V3, centre: V3): V3 => {
    const out = norm([pos[0] - centre[0], pos[1] - centre[1], pos[2] - centre[2]]);
    const k = recipe.roundNormals;
    return norm([
      own[0] * (1 - k) + out[0] * k,
      own[1] * (1 - k) + out[1] * k,
      own[2] * (1 - k) + out[2] * k,
    ]);
  };
  const count = recipe.cards[lod];
  const size0 = recipe.sizeM[lod];

  if (recipe.kind === 'fronds') {
    const segments = Math.max(1, recipe.segments[lod]);
    const centre: V3 = [0, -0.2, 0];
    for (let i = 0; i < count; i++) {
      const azimuth = (i / count) * Math.PI * 2 + (rng.next() - 0.5) * 0.6;
      const length = size0 * (0.75 + rng.next() * 0.5);
      const halfW = (length * recipe.widthFrac) / 2;
      // Rising steeply, then arching over: the angle from vertical grows along the frond.
      const start = 0.35 + rng.next() * 0.35;
      const end = start + 0.9 + recipe.arch * 0.9;
      const dir: V3 = [Math.cos(azimuth), 0, Math.sin(azimuth)];
      const side: V3 = [-dir[2], 0, dir[0]];
      let pos: V3 = [dir[0] * 0.05, 0, dir[2] * 0.05];
      const rows: number[][] = [];
      for (let s = 0; s <= segments; s++) {
        const f = s / segments;
        if (s > 0) {
          const angle = start + (end - start) * ((s - 0.5) / segments);
          const step = length / segments;
          pos = [
            pos[0] + dir[0] * Math.sin(angle) * step,
            pos[1] + Math.cos(angle) * step,
            pos[2] + dir[2] * Math.sin(angle) * step,
          ];
        }
        // The frond's own normal: up, tipping outwards as it arches.
        const angleHere = start + (end - start) * f;
        const own = norm([
          -dir[0] * Math.cos(angleHere),
          Math.sin(angleHere),
          -dir[2] * Math.cos(angleHere),
        ]);
        const width = halfW * (s === 0 ? 0.6 : 1);
        rows.push(
          [-1, 1].map((k) =>
            vertex(
              [pos[0] + side[0] * width * k, pos[1], pos[2] + side[2] * width * k],
              rounded(own, pos, centre),
              (k + 1) / 2,
              f,
              f,
            ),
          ),
        );
      }
      for (let s = 0; s < segments; s++) {
        const [a = 0, b = 0] = rows[s] ?? [];
        const [c = 0, d = 0] = rows[s + 1] ?? [];
        idx.push(a, b, d, a, d, c);
      }
    }
  } else {
    const domeH = recipe.arch;
    const R = recipe.radiusM;
    const centre: V3 = [0, domeH * 0.2, 0];
    for (let i = 0; i < count; i++) {
      // A point on (or a little inside) the dome.
      const a = rng.next() * Math.PI * 2;
      const r = Math.sqrt(rng.next()) * R;
      const y = domeH * Math.sqrt(Math.max(0, 1 - (r / R) ** 2)) * (0.55 + rng.next() * 0.45);
      const at: V3 = [Math.cos(a) * r, y, Math.sin(a) * r];
      const size = size0 * (0.75 + rng.next() * 0.5);
      // Turned roughly outwards and upwards, at random round its own axis.
      const out = norm([at[0], at[1] + domeH * 0.5, at[2]]);
      const spin = rng.next() * Math.PI * 2;
      const ref: V3 = Math.abs(out[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      const u1 = norm([
        out[1] * ref[2] - out[2] * ref[1],
        out[2] * ref[0] - out[0] * ref[2],
        out[0] * ref[1] - out[1] * ref[0],
      ]);
      const v1 = norm([
        out[1] * u1[2] - out[2] * u1[1],
        out[2] * u1[0] - out[0] * u1[2],
        out[0] * u1[1] - out[1] * u1[0],
      ]);
      const cu: V3 = [
        u1[0] * Math.cos(spin) + v1[0] * Math.sin(spin),
        u1[1] * Math.cos(spin) + v1[1] * Math.sin(spin),
        u1[2] * Math.cos(spin) + v1[2] * Math.sin(spin),
      ];
      const cv: V3 = [
        v1[0] * Math.cos(spin) - u1[0] * Math.sin(spin),
        v1[1] * Math.cos(spin) - u1[1] * Math.sin(spin),
        v1[2] * Math.cos(spin) - u1[2] * Math.sin(spin),
      ];
      const corner = (su: number, sv: number): V3 => [
        at[0] + (cu[0] * su + cv[0] * sv) * size,
        Math.max(0, at[1] + (cu[1] * su + cv[1] * sv) * size),
        at[2] + (cu[2] * su + cv[2] * sv) * size,
      ];
      const sway = 0.4 + 0.6 * (y / Math.max(domeH, 0.01));
      const normal = rounded(out, at, centre);
      const ids = [
        vertex(corner(-0.5, -0.5), normal, 0, 0, sway * 0.6),
        vertex(corner(0.5, -0.5), normal, 1, 0, sway * 0.6),
        vertex(corner(0.5, 0.5), normal, 1, 1, sway),
        vertex(corner(-0.5, 0.5), normal, 0, 1, sway),
      ];
      const [a0 = 0, b0 = 0, c0 = 0, d0 = 0] = ids;
      idx.push(a0, b0, c0, a0, c0, d0);
    }
  }

  const vertices = p.length / 3;
  return {
    foliage: {
      positions: new Float32Array(p),
      normals: new Float32Array(n),
      uvs: new Float32Array(t),
      sway: new Float32Array(w),
      indices: vertices < 65_536 ? new Uint16Array(idx) : new Uint32Array(idx),
    },
    heightM: height,
    radiusM: radius,
    triangles: idx.length / 3,
  };
}
