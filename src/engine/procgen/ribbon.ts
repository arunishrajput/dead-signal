/**
 * Ribbons along dense centerlines (roads, P5.1): a strip of cross-sections with a crown, cut into
 * pieces by the chunk grid so each piece streams with its chunk. Pure and transferable, like the
 * rest of `engine/procgen`.
 *
 * A cross-section runs from the right margin through the paved edge, the centre and the left
 * paved edge to the left margin (right and left of the direction of travel, three's right-handed
 * frame with y up). The surface rises from the edges to the crown by `camberM`
 * (straight lines, a road's cross-fall); the margins stay at edge height, so a material can break
 * the paved edge up across them. Attributes:
 * - `uv`: (metres across from the centre, positive to the right; metres along the line), so
 *   texture sets tile at their real size;
 * - `edge`: metres inside the paved edge (the half-width at the centre, 0 at the paved edges,
 *   negative across the margins).
 */
import type { Polyline } from './spline';

export type RibbonOptions = {
  /** Half the paved width, m. */
  readonly halfWidthM: number;
  /** Extra width each side beyond the paved edge, m. */
  readonly marginM: number;
  /** Rise of the centre above the paved edges, m. */
  readonly camberM: number;
  /** Lift of the paved edges above the line's height, m. */
  readonly liftM: number;
  /** Cross-section vertices between the centre and each paved edge, excluding the centre (≥ 1). */
  readonly divisions: number;
  /** Keep the strip from point i to point i + 1 (default: all). Junction and bridge clips. */
  readonly keep?: (i: number) => boolean;
};

export type RibbonGrid = {
  /** The grid covers ±halfExtentM. */
  readonly halfExtentM: number;
  readonly chunkSizeM: number;
};

/** One chunk's share of every ribbon added to a builder. Positions are in world space. */
export type RibbonPiece = {
  readonly cx: number;
  readonly cz: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  readonly uvs: Float32Array;
  readonly edges: Float32Array;
  readonly indices: Uint16Array | Uint32Array;
  readonly minY: number;
  readonly maxY: number;
};

export type RibbonBuilder = {
  /** Adds a ribbon along `line` at `heights` (one per line point). */
  add(line: Polyline, heights: ArrayLike<number>, options: RibbonOptions): void;
  /** The pieces, one per chunk the ribbons touch, ordered by chunk (z, then x). */
  build(): RibbonPiece[];
};

type PieceArrays = {
  readonly cx: number;
  readonly cz: number;
  readonly p: number[];
  readonly n: number[];
  readonly t: number[];
  readonly e: number[];
  readonly idx: number[];
};

/** Cross-section offsets (right positive) and each one's distance inside the paved edge. */
function crossSection(o: RibbonOptions): { offsets: number[]; edges: number[] } {
  const h = o.halfWidthM;
  const steps = Math.max(1, Math.round(o.divisions));
  const offsets: number[] = [h + o.marginM];
  for (let k = 0; k < steps; k++) offsets.push(h * (1 - k / steps));
  offsets.push(0);
  for (let k = steps - 1; k >= 0; k--) offsets.push(-h * (1 - k / steps));
  offsets.push(-(h + o.marginM));
  return { offsets, edges: offsets.map((x) => h - Math.abs(x)) };
}

export function createRibbonBuilder(grid: RibbonGrid): RibbonBuilder {
  const side = Math.round((2 * grid.halfExtentM) / grid.chunkSizeM);
  const pieces = new Map<number, PieceArrays>();
  const pieceAt = (x: number, z: number): PieceArrays => {
    const cx = Math.min(
      side - 1,
      Math.max(0, Math.floor((x + grid.halfExtentM) / grid.chunkSizeM)),
    );
    const cz = Math.min(
      side - 1,
      Math.max(0, Math.floor((z + grid.halfExtentM) / grid.chunkSizeM)),
    );
    const key = cz * side + cx;
    let piece = pieces.get(key);
    if (!piece) {
      piece = { cx, cz, p: [], n: [], t: [], e: [], idx: [] };
      pieces.set(key, piece);
    }
    return piece;
  };

  return {
    add(line, heights, options) {
      const count = line.count;
      if (count < 2) return;
      const { offsets, edges } = crossSection(options);
      const across = offsets.length;
      // Every cross-section's vertices, then normals from their neighbours.
      const pos = new Float64Array(count * across * 3);
      for (let i = 0; i < count; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(count - 1, i + 1);
        const tx = (line.x[i1] ?? 0) - (line.x[i0] ?? 0);
        const tz = (line.z[i1] ?? 0) - (line.z[i0] ?? 0);
        const len = Math.hypot(tx, tz) || 1;
        // Right of the direction of travel (y up, right-handed): forward × up = (−tz, 0, tx).
        const rx = -tz / len;
        const rz = tx / len;
        const x = line.x[i] ?? 0;
        const z = line.z[i] ?? 0;
        const y = (heights[i] ?? 0) + options.liftM;
        for (let j = 0; j < across; j++) {
          const o = offsets[j] ?? 0;
          const crown = options.camberM * Math.max(0, 1 - Math.abs(o) / options.halfWidthM);
          const v = (i * across + j) * 3;
          pos[v] = x + rx * o;
          pos[v + 1] = y + crown;
          pos[v + 2] = z + rz * o;
        }
      }
      const nor = new Float32Array(count * across * 3);
      const at = (i: number, j: number, c: number): number => pos[(i * across + j) * 3 + c] ?? 0;
      for (let i = 0; i < count; i++) {
        const i0 = Math.max(0, i - 1);
        const i1 = Math.min(count - 1, i + 1);
        for (let j = 0; j < across; j++) {
          const j0 = Math.max(0, j - 1);
          const j1 = Math.min(across - 1, j + 1);
          // Along (forward) × across (j grows towards the left) points up.
          const fx = at(i1, j, 0) - at(i0, j, 0);
          const fy = at(i1, j, 1) - at(i0, j, 1);
          const fz = at(i1, j, 2) - at(i0, j, 2);
          const rx = at(i, j1, 0) - at(i, j0, 0);
          const ry = at(i, j1, 1) - at(i, j0, 1);
          const rz = at(i, j1, 2) - at(i, j0, 2);
          let nx = fy * rz - fz * ry;
          let ny = fz * rx - fx * rz;
          let nz = fx * ry - fy * rx;
          if (ny < 0) {
            nx = -nx;
            ny = -ny;
            nz = -nz;
          }
          const l = Math.hypot(nx, ny, nz) || 1;
          const v = (i * across + j) * 3;
          nor[v] = nx / l;
          nor[v + 1] = ny / l;
          nor[v + 2] = nz / l;
        }
      }

      // Strips go to the chunk holding their centerline midpoint; a run of strips in one chunk
      // shares its cross-sections.
      let current: PieceArrays | null = null;
      let lastBase = -1;
      for (let i = 0; i < count - 1; i++) {
        if (options.keep && !options.keep(i)) {
          current = null;
          continue;
        }
        const mx = 0.5 * ((line.x[i] ?? 0) + (line.x[i + 1] ?? 0));
        const mz = 0.5 * ((line.z[i] ?? 0) + (line.z[i + 1] ?? 0));
        const piece = pieceAt(mx, mz);
        const emit = (k: number): number => {
          const base = piece.p.length / 3;
          for (let j = 0; j < across; j++) {
            const v = (k * across + j) * 3;
            piece.p.push(pos[v] ?? 0, pos[v + 1] ?? 0, pos[v + 2] ?? 0);
            piece.n.push(nor[v] ?? 0, nor[v + 1] ?? 0, nor[v + 2] ?? 0);
            piece.t.push(offsets[j] ?? 0, line.s[k] ?? 0);
            piece.e.push(edges[j] ?? 0);
          }
          return base;
        };
        const a = piece === current ? lastBase : emit(i);
        const b = emit(i + 1);
        for (let j = 0; j < across - 1; j++) {
          // Counter-clockwise seen from above; j runs from the right margin to the left one.
          const a0 = a + j;
          const a1 = a + j + 1;
          const b0 = b + j;
          const b1 = b + j + 1;
          piece.idx.push(a0, b0, a1, a1, b0, b1);
        }
        current = piece;
        lastBase = b;
      }
    },
    build() {
      const keys = [...pieces.keys()].sort((a, b) => a - b);
      return keys.flatMap((key) => {
        const piece = pieces.get(key);
        if (!piece || piece.idx.length === 0) return [];
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        for (let v = 1; v < piece.p.length; v += 3) {
          const y = piece.p[v] ?? 0;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
        const vertices = piece.p.length / 3;
        return [
          {
            cx: piece.cx,
            cz: piece.cz,
            positions: new Float32Array(piece.p),
            normals: new Float32Array(piece.n),
            uvs: new Float32Array(piece.t),
            edges: new Float32Array(piece.e),
            indices: vertices < 65_536 ? new Uint16Array(piece.idx) : new Uint32Array(piece.idx),
            minY,
            maxY,
          },
        ];
      });
    },
  };
}
