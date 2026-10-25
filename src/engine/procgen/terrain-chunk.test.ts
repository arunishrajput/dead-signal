import { describe, expect, it } from 'vitest';
import type { TerrainSpec } from './terrain';
import { createTerrain } from './terrain';
import type { TerrainGrid } from './terrain-chunk';
import {
  chunksPerSide,
  chunkTransferables,
  generateTerrainChunk,
  terrainChunkJobs,
} from './terrain-chunk';

const LAYER = { amplitudeM: 12, wavelengthM: 150, octaves: 3, gain: 0.5, lacunarity: 2 };

const SPEC: TerrainSpec = {
  seed: 3,
  halfExtentM: 256,
  datum: [0, 0],
  bowl: {
    center: [0, 0],
    exponent: 4,
    innerRadiusM: 100,
    outerRadiusM: 250,
    rimHeightsM: [80, 80, 80, 80],
    floorM: -100,
  },
  hills: LAYER,
  mountains: { ...LAYER, amplitudeM: 20 },
  detail: { ...LAYER, amplitudeM: 0.5, wavelengthM: 8 },
  warp: { amplitudeM: 10, wavelengthM: 200 },
  calm: [],
  ridges: [],
  terraces: [],
  pads: [{ center: [0, 0], heightM: 0, radiusM: 40, blendM: 20, ground: [0, 0, 0, 1] }],
  roads: [],
  embankment: { slope: 1, maxM: 20 },
  channels: [],
  ground: { default: [0, 1, 0, 0], zones: [] },
};

const GRID: TerrainGrid = {
  halfExtentM: 256,
  chunkSizeM: 64,
  lod0Cells: 32,
  skirtDepthM: [2, 4, 8],
};

const terrain = createTerrain(SPEC);
const chunk = (cx: number, cz: number, lod = 0, collider = false) =>
  generateTerrainChunk(terrain, GRID, { cx, cz, lod, collider });

describe('generateTerrainChunk', () => {
  it('halves the grid per LOD and adds a skirt round the edge', () => {
    expect(chunksPerSide(GRID)).toBe(8);
    for (const lod of [0, 1, 2]) {
      const data = chunk(3, 4, lod);
      const cells = 32 >> lod;
      expect(data.side).toBe(cells + 1);
      const vertices = (cells + 1) ** 2 + 4 * (cells + 1);
      expect(data.positions.length).toBe(vertices * 3);
      expect(data.normals.length).toBe(vertices * 3);
      expect(data.ground.length).toBe(vertices * 4);
      expect(data.indices.length).toBe(cells * cells * 6 + 4 * cells * 6);
      expect(Math.max(...data.indices)).toBeLessThan(vertices);
    }
  });

  it('places vertices at the terrain height, relative to the chunk corner', () => {
    const data = chunk(5, 2);
    expect(data.originX).toBe(-256 + 5 * 64);
    expect(data.originZ).toBe(-256 + 2 * 64);
    for (const v of [0, 7, 100, data.side * data.side - 1]) {
      const x = data.originX + (data.positions[v * 3] ?? 0);
      const z = data.originZ + (data.positions[v * 3 + 2] ?? 0);
      expect(data.positions[v * 3 + 1]).toBeCloseTo(terrain.height(x, z), 4);
    }
    const ys = [];
    for (let v = 0; v < data.side * data.side; v++) ys.push(data.positions[v * 3 + 1] ?? 0);
    expect(data.minY).toBeCloseTo(Math.min(...ys), 4);
    expect(data.maxY).toBeCloseTo(Math.max(...ys), 4);
  });

  it('shares edge vertices and normals exactly with its neighbour at the same LOD', () => {
    const a = chunk(2, 3);
    const b = chunk(3, 3); // +x neighbour
    const s = a.side;
    for (let j = 0; j < s; j++) {
      const va = s - 1 + j * s; // a's +x edge
      const vb = j * s; // b's −x edge
      expect(a.positions[va * 3 + 1]).toBe(b.positions[vb * 3 + 1]);
      for (let c = 0; c < 3; c++) expect(a.normals[va * 3 + c]).toBe(b.normals[vb * 3 + c]);
    }
  });

  it('points normals up on a flat pad and normalizes them everywhere', () => {
    const data = chunk(4, 4); // corner at the origin: the pad
    expect(data.normals[1]).toBeCloseTo(1, 6);
    for (let v = 0; v < data.side * data.side; v++) {
      const n = Math.hypot(
        data.normals[v * 3] ?? 0,
        data.normals[v * 3 + 1] ?? 0,
        data.normals[v * 3 + 2] ?? 0,
      );
      expect(n).toBeCloseTo(1, 5);
    }
  });

  it('winds every triangle to face up, and skirts to face out and hang below the edge', () => {
    const data = chunk(1, 6, 1);
    const p = (i: number) =>
      [
        data.positions[i * 3] ?? 0,
        data.positions[i * 3 + 1] ?? 0,
        data.positions[i * 3 + 2] ?? 0,
      ] as const;
    const normalOf = (t: number) => {
      const [a, b, c] = [0, 1, 2].map((k) => p(data.indices[t * 3 + k] ?? 0));
      if (!a || !b || !c) throw new Error('bad triangle');
      const e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      return [
        (e1[1] ?? 0) * (e2[2] ?? 0) - (e1[2] ?? 0) * (e2[1] ?? 0),
        (e1[2] ?? 0) * (e2[0] ?? 0) - (e1[0] ?? 0) * (e2[2] ?? 0),
        (e1[0] ?? 0) * (e2[1] ?? 0) - (e1[1] ?? 0) * (e2[0] ?? 0),
      ];
    };
    const cells = data.side - 1;
    const gridTriangles = cells * cells * 2;
    for (let t = 0; t < gridTriangles; t++) expect(normalOf(t)[1]).toBeGreaterThan(0);
    // Skirt triangles: the −z edge first (normal −z), then +x, +z, −x.
    const outward = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    for (let e = 0; e < 4; e++) {
      const t = gridTriangles + e * cells * 2;
      const n = normalOf(t);
      const [ox = 0, oz = 0] = outward[e] ?? [];
      expect((n[0] ?? 0) * ox + (n[2] ?? 0) * oz, `edge ${e}`).toBeGreaterThan(0);
      expect(n[1]).toBeCloseTo(0, 6);
    }
    const skirt = data.side * data.side;
    expect(data.positions[skirt * 3 + 1]).toBeCloseTo((data.positions[1] ?? 0) - 4, 5);
  });

  it('stores ground weights as bytes summing to about 255', () => {
    const data = chunk(4, 4);
    for (let v = 0; v < data.side * data.side; v += 37) {
      let sum = 0;
      for (let c = 0; c < 4; c++) sum += data.ground[v * 4 + c] ?? 0;
      expect(Math.abs(sum - 255)).toBeLessThanOrEqual(2);
    }
    expect(data.ground[3]).toBe(255); // the pad's gravel at the corner
  });

  it('returns LOD-0 collider heights in Rapier order, at any mesh LOD', () => {
    const lod0 = chunk(2, 5, 0, true);
    const lod2 = chunk(2, 5, 2, true);
    expect(chunk(2, 5).colliderHeights).toBeNull();
    const n = 33;
    expect(lod0.colliderHeights).toHaveLength(n * n);
    expect(Array.from(lod2.colliderHeights ?? [])).toEqual(Array.from(lod0.colliderHeights ?? []));
    // heights[row + col · n]: row along z, col along x.
    const col = 7;
    const row = 19;
    const x = lod0.originX + col * 2;
    const z = lod0.originZ + row * 2;
    expect(lod0.colliderHeights?.[row + col * n]).toBeCloseTo(terrain.height(x, z), 4);
  });

  it('lists every buffer to transfer', () => {
    const data = chunk(0, 0, 0, true);
    expect(chunkTransferables(data)).toHaveLength(5);
    expect(chunkTransferables(chunk(0, 0))).toHaveLength(4);
  });
});

describe('terrainChunkJobs', () => {
  it('builds the same chunk as generateTerrainChunk once initialized', () => {
    const jobs = terrainChunkJobs();
    expect(() => jobs.run({ cx: 0, cz: 0, lod: 0, collider: false })).toThrow(/before init/);
    jobs.init({ spec: SPEC, grid: GRID });
    const { result } = jobs.run({ cx: 6, cz: 1, lod: 1, collider: true });
    const direct = chunk(6, 1, 1, true);
    expect(Array.from(result.positions)).toEqual(Array.from(direct.positions));
    expect(Array.from(result.colliderHeights ?? [])).toEqual(
      Array.from(direct.colliderHeights ?? []),
    );
  });
});
