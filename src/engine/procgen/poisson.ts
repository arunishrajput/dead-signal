/**
 * Poisson-disk sampling (Bridson 2007, "Fast Poisson Disk Sampling in Arbitrary Dimensions"):
 * points at least `radius` apart, evenly but irregularly spread — trees, rocks, debris, without the
 * clumps and gaps of uniform random placement. Deterministic for a given RNG.
 */
import type { Rng } from './rng';

export type PoissonOptions = {
  /** Sample area, [0, width) × [0, height). */
  readonly width: number;
  readonly height: number;
  /** Minimum distance between samples. */
  readonly radius: number;
  /** Candidates tried around each active sample before it retires (Bridson's k). */
  readonly maxAttempts?: number;
  /** A density mask: candidates where it returns false are rejected (roads, water, clearings). */
  readonly accept?: (x: number, y: number) => boolean;
  /**
   * Toroidal: distances wrap around the edges, so the pattern tiles seamlessly with itself (one
   * tile reused across chunks, shifted per chunk).
   */
  readonly wrap?: boolean;
};

/** How many random first points to try before giving up on a mask that rejects them all. */
const SEED_TRIES = 200;

/** Samples as interleaved `[x0, y0, x1, y1, …]`. */
export function poissonDisk(rng: Rng, o: PoissonOptions): Float32Array {
  const { width, height, radius } = o;
  const k = o.maxAttempts ?? 30;
  const accept = o.accept;
  if (width <= 0 || height <= 0 || radius <= 0) return new Float32Array(0);

  const wrap = o.wrap === true;
  // A grid of cells no wider than r/√2 holds at most one sample, so a neighbour check is a 5×5
  // cell scan. Cells divide the area exactly, so a wrapped scan lines up across the edges.
  const cols = Math.ceil(width / (radius / Math.SQRT2));
  const rows = Math.ceil(height / (radius / Math.SQRT2));
  const cellW = width / cols;
  const cellH = height / rows;
  const grid = new Int32Array(cols * rows).fill(-1);
  const xs: number[] = [];
  const ys: number[] = [];
  const active: number[] = [];
  const r2 = radius * radius;

  const fits = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x >= width || y >= height) return false;
    const cx = Math.floor(x / cellW);
    const cy = Math.floor(y / cellH);
    for (let dj = -2; dj <= 2; dj++) {
      let j = cy + dj;
      if (wrap) j = (j + rows) % rows;
      else if (j < 0 || j >= rows) continue;
      for (let di = -2; di <= 2; di++) {
        let i = cx + di;
        if (wrap) i = (i + cols) % cols;
        else if (i < 0 || i >= cols) continue;
        const s = grid[j * cols + i] ?? -1;
        if (s < 0) continue;
        let dx = Math.abs((xs[s] ?? 0) - x);
        let dy = Math.abs((ys[s] ?? 0) - y);
        if (wrap) {
          dx = Math.min(dx, width - dx);
          dy = Math.min(dy, height - dy);
        }
        if (dx * dx + dy * dy < r2) return false;
      }
    }
    return accept === undefined || accept(x, y);
  };

  const add = (x: number, y: number): void => {
    const index = xs.length;
    xs.push(x);
    ys.push(y);
    active.push(index);
    grid[
      Math.min(rows - 1, Math.floor(y / cellH)) * cols + Math.min(cols - 1, Math.floor(x / cellW))
    ] = index;
  };

  for (let t = 0; t < SEED_TRIES && xs.length === 0; t++) {
    const x = rng.next() * width;
    const y = rng.next() * height;
    if (accept === undefined || accept(x, y)) add(x, y);
  }

  while (active.length > 0) {
    // A random active sample (swap-remove keeps this O(1)).
    const ai = Math.floor(rng.next() * active.length);
    const s = active[ai] ?? 0;
    let placed = false;
    for (let attempt = 0; attempt < k; attempt++) {
      // Uniform by area in the annulus [r, 2r].
      const angle = rng.next() * 2 * Math.PI;
      const dist = radius * Math.sqrt(1 + 3 * rng.next());
      let x = (xs[s] ?? 0) + Math.cos(angle) * dist;
      let y = (ys[s] ?? 0) + Math.sin(angle) * dist;
      if (wrap) {
        x = ((x % width) + width) % width;
        y = ((y % height) + height) % height;
      }
      if (fits(x, y)) {
        add(x, y);
        placed = true;
        break;
      }
    }
    if (!placed) {
      active[ai] = active[active.length - 1] ?? 0;
      active.pop();
    }
  }

  const out = new Float32Array(xs.length * 2);
  for (let i = 0; i < xs.length; i++) {
    out[i * 2] = xs[i] ?? 0;
    out[i * 2 + 1] = ys[i] ?? 0;
  }
  return out;
}
