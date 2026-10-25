/**
 * A uniform grid over line segments, for "nearest segment of each feature" queries in hot loops
 * (terrain sampling runs per vertex). Each segment is listed in every cell its influence box
 * (the segment grown by `reachM`) overlaps; cells store segment ids in one flat array (CSR).
 */

export type SegmentInput = {
  readonly ax: number;
  readonly az: number;
  readonly bx: number;
  readonly bz: number;
  /** A value at each end, interpolated along the segment (a road's height, a river's bed). */
  readonly va: number;
  readonly vb: number;
  /** The feature the segment belongs to (index into the caller's list). */
  readonly owner: number;
  /** How far from the segment the feature still has an effect. */
  readonly reachM: number;
};

export type SegmentGrid = {
  readonly count: number;
  readonly ax: Float64Array;
  readonly az: Float64Array;
  readonly bx: Float64Array;
  readonly bz: Float64Array;
  readonly va: Float64Array;
  readonly vb: Float64Array;
  readonly owner: Int32Array;
  /** Segment ids of cell c are `items[start[c]]` up to `items[start[c + 1]]`. */
  readonly start: Int32Array;
  readonly items: Int32Array;
  /** The cell holding (x, z), or −1 outside the grid. */
  cellOf(x: number, z: number): number;
};

/** Builds the grid over the square ±`halfExtentM` with `cellM` cells. */
export function buildSegmentGrid(
  segments: readonly SegmentInput[],
  halfExtentM: number,
  cellM: number,
): SegmentGrid {
  const cols = Math.ceil((2 * halfExtentM) / cellM);
  const cells = cols * cols;
  const origin = -halfExtentM;
  const cellRange = (lo: number, hi: number): readonly [number, number] => [
    Math.max(0, Math.floor((lo - origin) / cellM)),
    Math.min(cols - 1, Math.floor((hi - origin) / cellM)),
  ];

  // Two passes: count per cell, then fill.
  const counts = new Int32Array(cells + 1);
  const visit = (seg: SegmentInput, add: (cell: number) => void): void => {
    const [c0, c1] = cellRange(
      Math.min(seg.ax, seg.bx) - seg.reachM,
      Math.max(seg.ax, seg.bx) + seg.reachM,
    );
    const [r0, r1] = cellRange(
      Math.min(seg.az, seg.bz) - seg.reachM,
      Math.max(seg.az, seg.bz) + seg.reachM,
    );
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) add(r * cols + c);
  };
  for (const seg of segments)
    visit(seg, (cell) => {
      counts[cell + 1] = (counts[cell + 1] ?? 0) + 1;
    });
  const start = new Int32Array(cells + 1);
  for (let c = 0; c < cells; c++) start[c + 1] = (start[c] ?? 0) + (counts[c + 1] ?? 0);
  const items = new Int32Array(start[cells] ?? 0);
  const fill = start.slice(0, cells);
  segments.forEach((seg, id) => {
    visit(seg, (cell) => {
      const at = fill[cell] ?? 0;
      items[at] = id;
      fill[cell] = at + 1;
    });
  });

  return {
    count: segments.length,
    ax: Float64Array.from(segments, (s) => s.ax),
    az: Float64Array.from(segments, (s) => s.az),
    bx: Float64Array.from(segments, (s) => s.bx),
    bz: Float64Array.from(segments, (s) => s.bz),
    va: Float64Array.from(segments, (s) => s.va),
    vb: Float64Array.from(segments, (s) => s.vb),
    owner: Int32Array.from(segments, (s) => s.owner),
    start,
    items,
    cellOf: (x, z) => {
      const c = Math.floor((x - origin) / cellM);
      const r = Math.floor((z - origin) / cellM);
      return c < 0 || r < 0 || c >= cols || r >= cols ? -1 : r * cols + c;
    },
  };
}

/** Per-owner nearest segment: distance² and the interpolated value. Reused across queries. */
export type NearestByOwner = {
  readonly distance2: Float64Array;
  readonly value: Float64Array;
};

export function createNearestByOwner(owners: number): NearestByOwner {
  return { distance2: new Float64Array(owners), value: new Float64Array(owners) };
}

/**
 * Fills `out` with, for each owner, the squared distance from (x, z) to its nearest segment in
 * the point's cell (∞ when none is listed there) and the value interpolated at that point.
 */
export function nearestByOwner(grid: SegmentGrid, x: number, z: number, out: NearestByOwner): void {
  out.distance2.fill(Number.POSITIVE_INFINITY);
  const cell = grid.cellOf(x, z);
  if (cell < 0) return;
  const end = grid.start[cell + 1] ?? 0;
  for (let k = grid.start[cell] ?? 0; k < end; k++) {
    const id = grid.items[k] ?? 0;
    const ax = grid.ax[id] ?? 0;
    const az = grid.az[id] ?? 0;
    const dx = (grid.bx[id] ?? 0) - ax;
    const dz = (grid.bz[id] ?? 0) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
    const ex = x - (ax + t * dx);
    const ez = z - (az + t * dz);
    const d2 = ex * ex + ez * ez;
    const owner = grid.owner[id] ?? 0;
    if (d2 < (out.distance2[owner] ?? Number.POSITIVE_INFINITY)) {
      out.distance2[owner] = d2;
      const va = grid.va[id] ?? 0;
      out.value[owner] = va + t * ((grid.vb[id] ?? 0) - va);
    }
  }
}
