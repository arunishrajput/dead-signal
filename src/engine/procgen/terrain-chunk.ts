/**
 * Terrain chunk data (ARCHITECTURE §10.2): one chunk's height grid at a LOD as transferable typed
 * arrays (positions, normals, ground weights, indices with skirts), plus LOD-0 heights for a
 * Rapier heightfield. Pure: it runs in the chunk workers and in tests, from the same `Terrain`.
 */
import type { JobHandler } from '../streaming/worker-host';
import type { Scatter, ScatterInstances, ScatterSpec } from './scatter';
import { createScatter } from './scatter';
import type { Terrain, TerrainSpec } from './terrain';
import { createTerrain, createTerrainSample } from './terrain';

/** How the world square is cut into chunks and how fine each LOD is. */
export type TerrainGrid = {
  /** The world square is ±halfExtentM. */
  readonly halfExtentM: number;
  readonly chunkSizeM: number;
  /** Cells per chunk side at LOD 0; each LOD halves it. */
  readonly lod0Cells: number;
  /** How far each LOD's skirts hang below its edges (hides cracks between LODs), m. */
  readonly skirtDepthM: readonly number[];
};

export type TerrainChunkRequest = {
  /** Chunk grid coordinates, 0 at the world's −x / −z edge. */
  readonly cx: number;
  readonly cz: number;
  readonly lod: number;
  /** Also return LOD-0 heights for a heightfield collider. */
  readonly collider: boolean;
  /** Also place the chunk's scatter (once per chunk visit: it doesn't depend on the LOD). */
  readonly scatter?: boolean;
};

export type TerrainChunkData = {
  readonly cx: number;
  readonly cz: number;
  readonly lod: number;
  /** The chunk's −x / −z corner in world space; positions are relative to it in x and z. */
  readonly originX: number;
  readonly originZ: number;
  /** Grid vertices per side (cells + 1). The skirt's 4 × side vertices follow them. */
  readonly side: number;
  readonly positions: Float32Array;
  readonly normals: Float32Array;
  /** 4 ground weights per vertex, 0–255 (a normalized attribute). */
  readonly ground: Uint8Array;
  readonly indices: Uint16Array;
  readonly minY: number;
  readonly maxY: number;
  /**
   * LOD-0 heights in Rapier's heightfield order, `(lod0Cells + 1)²` of them, column-major with
   * rows along z: `heights[row + col * (lod0Cells + 1)]`. Null unless requested.
   */
  readonly colliderHeights: Float32Array | null;
  /** The chunk's scatter instances per variant, when requested (`engine/procgen/scatter.ts`). */
  readonly scatter: readonly ScatterInstances[] | null;
  /** Time spent generating, ms (measured where it ran), and the scatter's share of it. */
  readonly buildMs: number;
  readonly scatterMs: number;
};

/** What a chunk worker needs to build the same terrain (and scatter) as the main thread. */
export type TerrainChunkInit = {
  readonly spec: TerrainSpec;
  readonly grid: TerrainGrid;
  readonly scatter?: ScatterSpec | null;
};

/** Chunks per side of the world. */
export function chunksPerSide(grid: TerrainGrid): number {
  return Math.round((2 * grid.halfExtentM) / grid.chunkSizeM);
}

/** The −x / −z corner of chunk (cx, cz) in world space. */
export function chunkOriginX(grid: TerrainGrid, cx: number): number {
  return -grid.halfExtentM + cx * grid.chunkSizeM;
}

export function chunkOriginZ(grid: TerrainGrid, cz: number): number {
  return -grid.halfExtentM + cz * grid.chunkSizeM;
}

/**
 * Builds one chunk. Normals come from central differences over the LOD's own grid with a
 * one-cell apron, so neighbours at the same LOD share edge normals exactly. Triangles split each
 * cell along the same diagonal as Rapier's heightfield (+x corner to +z corner), so the LOD-0
 * mesh and the collider are the same surface.
 */
export function generateTerrainChunk(
  terrain: Terrain,
  grid: TerrainGrid,
  request: TerrainChunkRequest,
  now: () => number = () => performance.now(),
  scatter: Scatter | null = null,
): TerrainChunkData {
  const started = now();
  const { cx, cz, lod } = request;
  const cells = Math.max(1, grid.lod0Cells >> lod);
  const side = cells + 1;
  const step = grid.chunkSizeM / cells;
  const originX = chunkOriginX(grid, cx);
  const originZ = chunkOriginZ(grid, cz);

  // Heights with a one-vertex apron: (side + 2)², index (i + 1) + (j + 1) · (side + 2).
  const apron = side + 2;
  const heights = new Float64Array(apron * apron);
  const vertexCount = side * side;
  const skirtCount = 4 * side;
  const positions = new Float32Array((vertexCount + skirtCount) * 3);
  const normals = new Float32Array((vertexCount + skirtCount) * 3);
  const ground = new Uint8Array((vertexCount + skirtCount) * 4);
  const sample = createTerrainSample();
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let j = -1; j <= side; j++) {
    for (let i = -1; i <= side; i++) {
      const x = originX + i * step;
      const z = originZ + j * step;
      const inside = i >= 0 && j >= 0 && i < side && j < side;
      let h: number;
      if (inside) {
        terrain.sample(x, z, sample);
        h = sample.height;
        const v = i + j * side;
        for (let c = 0; c < 4; c++) ground[v * 4 + c] = Math.round((sample.ground[c] ?? 0) * 255);
        positions[v * 3] = i * step;
        positions[v * 3 + 1] = h;
        positions[v * 3 + 2] = j * step;
        if (h < minY) minY = h;
        if (h > maxY) maxY = h;
      } else {
        h = terrain.height(x, z);
      }
      heights[i + 1 + (j + 1) * apron] = h;
    }
  }
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const at = (di: number, dj: number): number =>
        heights[i + 1 + di + (j + 1 + dj) * apron] ?? 0;
      // n ∝ (−∂h/∂x, 1, −∂h/∂z)
      const nx = -(at(1, 0) - at(-1, 0)) / (2 * step);
      const nz = -(at(0, 1) - at(0, -1)) / (2 * step);
      const len = Math.hypot(nx, 1, nz);
      const v = (i + j * side) * 3;
      normals[v] = nx / len;
      normals[v + 1] = 1 / len;
      normals[v + 2] = nz / len;
    }
  }

  // Skirts: each edge's vertices again, lowered, with the edge's normal and ground.
  const depth = grid.skirtDepthM[lod] ?? grid.skirtDepthM[grid.skirtDepthM.length - 1] ?? 1;
  const edges: readonly ((k: number) => number)[] = [
    (k) => k, // −z edge, +x along k
    (k) => cells + k * side, // +x edge, +z along k
    (k) => cells - k + cells * side, // +z edge, −x along k
    (k) => (cells - k) * side, // −x edge, −z along k
  ];
  edges.forEach((edge, e) => {
    for (let k = 0; k < side; k++) {
      const src = edge(k);
      const dst = vertexCount + e * side + k;
      positions[dst * 3] = positions[src * 3] ?? 0;
      positions[dst * 3 + 1] = (positions[src * 3 + 1] ?? 0) - depth;
      positions[dst * 3 + 2] = positions[src * 3 + 2] ?? 0;
      for (let c = 0; c < 3; c++) normals[dst * 3 + c] = normals[src * 3 + c] ?? 0;
      for (let c = 0; c < 4; c++) ground[dst * 4 + c] = ground[src * 4 + c] ?? 0;
    }
  });

  const indices = new Uint16Array(cells * cells * 6 + 4 * cells * 6);
  let n = 0;
  for (let j = 0; j < cells; j++) {
    for (let i = 0; i < cells; i++) {
      const v00 = i + j * side;
      const v10 = v00 + 1; // +x
      const v01 = v00 + side; // +z
      const v11 = v01 + 1;
      // Counter-clockwise seen from above, split along v10–v01 (Rapier's diagonal).
      indices[n++] = v00;
      indices[n++] = v01;
      indices[n++] = v10;
      indices[n++] = v10;
      indices[n++] = v01;
      indices[n++] = v11;
    }
  }
  // Every edge walks the boundary the same way round (−z edge towards +x, then +x, +z, −x), so
  // (top k, top k+1, skirt k) faces outwards on all four: the −z edge's skirt gets a −z normal.
  edges.forEach((edge, e) => {
    for (let k = 0; k < cells; k++) {
      const a = edge(k);
      const b = edge(k + 1);
      const sa = vertexCount + e * side + k;
      const sb = sa + 1;
      indices[n++] = a;
      indices[n++] = b;
      indices[n++] = sa;
      indices[n++] = b;
      indices[n++] = sb;
      indices[n++] = sa;
    }
  });

  let colliderHeights: Float32Array | null = null;
  if (request.collider) {
    const cells0 = grid.lod0Cells;
    const n0 = cells0 + 1;
    const step0 = grid.chunkSizeM / cells0;
    colliderHeights = new Float32Array(n0 * n0);
    for (let col = 0; col < n0; col++) {
      for (let row = 0; row < n0; row++) {
        colliderHeights[row + col * n0] =
          lod === 0
            ? (heights[col + 1 + (row + 1) * apron] ?? 0)
            : terrain.height(originX + col * step0, originZ + row * step0);
      }
    }
  }

  const scatterStarted = now();
  const placed = request.scatter && scatter ? scatter.chunk(cx, cz) : null;
  const finished = now();
  return {
    cx,
    cz,
    lod,
    originX,
    originZ,
    side,
    positions,
    normals,
    ground,
    indices,
    minY,
    maxY,
    colliderHeights,
    scatter: placed,
    buildMs: finished - started,
    scatterMs: placed ? finished - scatterStarted : 0,
  };
}

/** The buffers to transfer (not copy) when posting a chunk. */
export function chunkTransferables(data: TerrainChunkData): ArrayBuffer[] {
  const buffers = [data.positions, data.normals, data.ground, data.indices].map(
    (a) => a.buffer as ArrayBuffer,
  );
  if (data.colliderHeights) buffers.push(data.colliderHeights.buffer as ArrayBuffer);
  for (const layer of data.scatter ?? []) buffers.push(layer.data.buffer as ArrayBuffer);
  return buffers;
}

/** The chunk worker's job: build the terrain on init, then one chunk per job. */
export function terrainChunkJobs(): JobHandler<
  TerrainChunkInit,
  TerrainChunkRequest,
  TerrainChunkData
> {
  let state: { terrain: Terrain; grid: TerrainGrid; scatter: Scatter | null } | null = null;
  return {
    init: ({ spec, grid, scatter }) => {
      const terrain = createTerrain(spec);
      state = { terrain, grid, scatter: scatter ? createScatter(terrain, scatter, grid) : null };
    },
    run: (request) => {
      if (!state) throw new Error('[chunkgen] job before init');
      const data = generateTerrainChunk(
        state.terrain,
        state.grid,
        request,
        undefined,
        state.scatter,
      );
      return { result: data, transfer: chunkTransferables(data) };
    },
  };
}
