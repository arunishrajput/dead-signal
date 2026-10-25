import { describe, expect, it } from 'vitest';
import type { ScatterInstances, ScatterLayerSpec, ScatterSpec } from './scatter';
import { bandValue, createScatter, SCATTER_STRIDE } from './scatter';
import type { TerrainSpec } from './terrain';
import { createTerrain } from './terrain';

const FLAT = { amplitudeM: 0, wavelengthM: 100, octaves: 1, gain: 0.5, lacunarity: 2 };

/** Flat ground at 0 over ±128 m (4 × 4 chunks of 64 m), a road along z = 0 and a pad. */
const TERRAIN: TerrainSpec = {
  seed: 3,
  halfExtentM: 128,
  datum: [0, 0],
  bowl: {
    center: [0, 0],
    exponent: 4,
    innerRadiusM: 1000,
    outerRadiusM: 2000,
    rimHeightsM: [0, 0, 0, 0],
    floorM: -100,
  },
  hills: FLAT,
  mountains: FLAT,
  detail: FLAT,
  warp: { amplitudeM: 0, wavelengthM: 100 },
  calm: [],
  ridges: [],
  terraces: [],
  pads: [{ center: [-64, -64], heightM: 0, radiusM: 10, blendM: 5, ground: [0, 0, 0, 1] }],
  roads: [
    {
      points: [
        [-128, 0],
        [128, 0],
      ],
      widthM: 6,
      shoulderM: 2,
      gradeSmoothingM: 20,
      maxGrade: 0.1,
      ground: [0, 0, 0, 1],
    },
  ],
  embankment: { slope: 1, maxM: 10 },
  channels: [],
  ground: { default: [0, 1, 0, 0], zones: [] },
};
const terrain = createTerrain(TERRAIN);
const GRID = { halfExtentM: 128, chunkSizeM: 64 };

const layer = (overrides: Partial<ScatterLayerSpec> = {}): ScatterLayerSpec => ({
  id: 'trees',
  spacingM: 4,
  density: { default: 1, zones: [] },
  clearance: { roadM: 1.5, channelM: 0, padM: 2 },
  avoid: [],
  variants: [{ id: 'tree', weight: { default: 1, zones: [] }, scale: [0.8, 1.2] }],
  ...overrides,
});

const spec = (layers: ScatterLayerSpec[], overrides: Partial<ScatterSpec> = {}): ScatterSpec => ({
  seed: 11,
  zones: [],
  exclusions: [],
  layers,
  ...overrides,
});

/** Instances of one variant as [x, y, z, yaw, scale, nx, nz, rank] tuples. */
function rows(out: readonly ScatterInstances[], id: string): number[][] {
  const data = out.find((o) => o.id === id)?.data ?? new Float32Array(0);
  const result: number[][] = [];
  for (let i = 0; i < data.length; i += SCATTER_STRIDE) {
    result.push(Array.from(data.subarray(i, i + SCATTER_STRIDE)));
  }
  return result;
}

describe('scatter', () => {
  it('is deterministic per chunk, and chunks differ', () => {
    const a = createScatter(terrain, spec([layer()]), GRID);
    const b = createScatter(terrain, spec([layer()]), GRID);
    expect(b.chunk(0, 3)).toEqual(a.chunk(0, 3));
    const first = rows(a.chunk(0, 3), 'tree').map(([x, , z]) => [(x ?? 0) + 128, (z ?? 0) - 64]);
    const second = rows(a.chunk(1, 3), 'tree').map(([x, , z]) => [(x ?? 0) + 64, (z ?? 0) - 64]);
    expect(second).not.toEqual(first);
  });

  it('stays inside its chunk, on the ground, spaced, scaled and sorted by rank', () => {
    const scatter = createScatter(terrain, spec([layer()]), GRID);
    const trees = rows(scatter.chunk(0, 3), 'tree');
    expect(trees.length).toBeGreaterThan(60);
    let lastRank = -1;
    for (const [x = 0, y = 0, z = 0, yaw = 0, scale = 0, , , rank = 0] of trees) {
      expect(x).toBeGreaterThanOrEqual(-128);
      expect(x).toBeLessThan(-64);
      expect(z).toBeGreaterThanOrEqual(64);
      expect(z).toBeLessThan(128);
      expect(y).toBeCloseTo(terrain.height(x, z), 4);
      expect(yaw).toBeGreaterThanOrEqual(0);
      expect(scale).toBeGreaterThanOrEqual(0.8);
      expect(scale).toBeLessThanOrEqual(1.2);
      expect(rank).toBeGreaterThanOrEqual(lastRank);
      lastRank = rank;
    }
    for (let i = 0; i < trees.length; i++) {
      for (let j = i + 1; j < trees.length; j++) {
        const [xi = 0, , zi = 0] = trees[i] ?? [];
        const [xj = 0, , zj = 0] = trees[j] ?? [];
        expect(Math.hypot(xi - xj, zi - zj)).toBeGreaterThanOrEqual(4 - 1e-3);
      }
    }
  });

  it('thins by density, and zones blend it', () => {
    const full = rows(createScatter(terrain, spec([layer()]), GRID).chunk(0, 3), 'tree').length;
    const half = layer({ density: { default: 0.5, zones: [] } });
    const halved = rows(createScatter(terrain, spec([half]), GRID).chunk(0, 3), 'tree').length;
    expect(halved / full).toBeGreaterThan(0.35);
    expect(halved / full).toBeLessThan(0.65);

    // A clearing: density 0 inside a zone round (−96, 96).
    const clearing = spec([layer({ density: { default: 1, zones: [0] } })], {
      zones: [{ center: [-96, 96], radiusM: 20, blendM: 1 }],
    });
    const trees = rows(createScatter(terrain, clearing, GRID).chunk(0, 3), 'tree');
    const distances = trees.map(([x = 0, , z = 0]) => Math.hypot(x + 96, z - 96));
    expect(Math.min(...distances)).toBeGreaterThanOrEqual(20);
    expect(distances.filter((d) => d > 21).length).toBeGreaterThan(20);
  });

  it('keeps clear of roads, pads and exclusions', () => {
    const scatter = createScatter(
      terrain,
      spec([layer()], { exclusions: [{ center: [100, 100], radiusM: 15 }] }),
      GRID,
    );
    for (let cz = 0; cz < 4; cz++) {
      for (let cx = 0; cx < 4; cx++) {
        for (const [x = 0, , z = 0] of rows(scatter.chunk(cx, cz), 'tree')) {
          // Road core 3 + 2 m, then 1.5 m of clearance.
          expect(Math.abs(z)).toBeGreaterThanOrEqual(6.5 - 0.01);
          expect(Math.hypot(x + 64, z + 64)).toBeGreaterThanOrEqual(12);
          expect(Math.hypot(x - 100, z - 100)).toBeGreaterThanOrEqual(15);
        }
      }
    }
  });

  it('keeps later layers away from earlier ones', () => {
    const ferns = layer({
      id: 'undergrowth',
      spacingM: 1.5,
      avoid: [{ layer: 'trees', radiusM: 2 }],
      variants: [{ id: 'fern', weight: { default: 1, zones: [] }, scale: [1, 1] }],
    });
    const out = createScatter(terrain, spec([layer(), ferns]), GRID).chunk(0, 3);
    const trees = rows(out, 'tree');
    const fernRows = rows(out, 'fern');
    expect(fernRows.length).toBeGreaterThan(100);
    for (const [fx = 0, , fz = 0] of fernRows) {
      for (const [tx = 0, , tz = 0] of trees) {
        expect(Math.hypot(fx - tx, fz - tz)).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('picks variants by weight, height band and ground preference', () => {
    const mixed = layer({
      variants: [
        // The ground is at 0: a band ending at −10 never applies.
        {
          id: 'high-only',
          weight: { default: 5, zones: [] },
          height: { min: -100, max: -10, fade: 1 },
          scale: [1, 1],
        },
        // The ground is all channel 1: a preference for channel 0 alone is worth nothing.
        {
          id: 'wrong-ground',
          weight: { default: 5, zones: [] },
          ground: [1, 0, 0, 0],
          scale: [1, 1],
        },
        { id: 'a', weight: { default: 3, zones: [] }, scale: [1, 1] },
        { id: 'b', weight: { default: 1, zones: [] }, scale: [1, 1] },
      ],
    });
    const scatter = createScatter(terrain, spec([mixed]), GRID);
    let a = 0;
    let b = 0;
    for (const cz of [0, 3]) {
      for (const cx of [0, 1, 2, 3]) {
        const out = scatter.chunk(cx, cz);
        expect(rows(out, 'high-only').length).toBe(0);
        expect(rows(out, 'wrong-ground').length).toBe(0);
        a += rows(out, 'a').length;
        b += rows(out, 'b').length;
      }
    }
    expect(a / (a + b)).toBeGreaterThan(0.65);
    expect(a / (a + b)).toBeLessThan(0.85);
  });

  it('evaluates bands with fades and floors', () => {
    const band = { min: 0, max: 10, fade: 2 };
    expect(bandValue(band, 5)).toBe(1);
    expect(bandValue(band, -3)).toBe(0);
    expect(bandValue(band, 13)).toBe(0);
    expect(bandValue(band, -1)).toBeCloseTo(0.5, 6);
    expect(bandValue({ ...band, floor: 0.4 }, 20)).toBeCloseTo(0.4, 6);
    expect(bandValue(undefined, 99)).toBe(1);
  });
});
