import { describe, expect, it } from 'vitest';
import { nearestOnPolyline } from './spline';
import type { TerrainSpec } from './terrain';
import { createTerrain, createTerrainFeatures, createTerrainSample } from './terrain';

const LAYER = { amplitudeM: 10, wavelengthM: 200, octaves: 3, gain: 0.5, lacunarity: 2 };

/** A small valley: bowl, noise, one ridge, a terrace zone, two pads, a road and a river. */
const SPEC: TerrainSpec = {
  seed: 7,
  halfExtentM: 512,
  datum: [0, 0],
  bowl: {
    center: [0, 0],
    exponent: 4,
    innerRadiusM: 250,
    outerRadiusM: 500,
    rimHeightsM: [200, 200, 200, 200],
    floorM: -100,
  },
  hills: LAYER,
  mountains: { ...LAYER, amplitudeM: 40 },
  detail: { ...LAYER, amplitudeM: 0.3, wavelengthM: 10 },
  warp: { amplitudeM: 30, wavelengthM: 300 },
  calm: [],
  ridges: [
    {
      points: [
        [-200, 300],
        [200, 300],
      ],
      crestM: 60,
      halfWidthM: 120,
    },
  ],
  terraces: [{ center: [-150, -150], radiusM: 60, blendM: 20, stepM: 2, riserFraction: 0.3 }],
  pads: [
    { center: [0, 0], heightM: 0, radiusM: 30, blendM: 20, ground: [0, 0, 0, 1] },
    { center: [200, 100], heightM: null, radiusM: 20, blendM: 15, ground: [1, 0, 0, 0] },
  ],
  roads: [
    {
      points: [
        [0, 0],
        [100, 60],
        [200, 100],
      ],
      widthM: 6,
      shoulderM: 2,
      gradeSmoothingM: 40,
      maxGrade: 0.1,
      ground: [0, 0, 0.3, 0.7],
    },
  ],
  embankment: { slope: 1, maxM: 30 },
  channels: [
    {
      points: [
        [450, 450, 20],
        [300, -50, -5],
        [350, -450, -15],
      ],
      depthM: 3,
      widthM: 12,
      bankM: 4,
      wallSlope: 1.2,
      wallCurve: 0.01,
      wallRoughnessM: 10,
      ground: [0, 0, 1, 0],
    },
  ],
  ground: {
    default: [0, 1, 0, 0],
    zones: [{ center: [-150, -150], radiusM: 60, blendM: 20, weights: [0.5, 0, 0.5, 0] }],
  },
};

describe('createTerrain', () => {
  const terrain = createTerrain(SPEC);

  it('is deterministic: the same spec gives the same heights, a new seed different ones', () => {
    const again = createTerrain(SPEC);
    const reseeded = createTerrain({ ...SPEC, seed: 8 });
    let differs = 0;
    for (let i = 0; i < 200; i++) {
      const x = -500 + ((i * 37) % 1000);
      const z = -500 + ((i * 91) % 1000);
      expect(again.height(x, z)).toBe(terrain.height(x, z));
      if (reseeded.naturalHeight(x, z) !== terrain.naturalHeight(x, z)) differs++;
    }
    expect(differs).toBeGreaterThan(190);
  });

  it('puts the datum at 0 and rises to the rim', () => {
    expect(terrain.naturalHeight(0, 0)).toBeCloseTo(0, 6);
    expect(terrain.naturalHeight(-500, 0)).toBeGreaterThan(120);
    expect(terrain.naturalHeight(0, -500)).toBeGreaterThan(120);
  });

  it('raises the ground to a ridge crest', () => {
    expect(terrain.naturalHeight(0, 300)).toBeGreaterThan(55);
  });

  it('flattens pads to their height, or to the natural ground at their centre', () => {
    for (const [dx, dz] of [
      [0, 0],
      [20, 0],
      [-14, 14],
    ] as const) {
      expect(terrain.height(dx, dz)).toBeCloseTo(0, 6);
    }
    const natural = terrain.naturalHeight(200, 100);
    expect(terrain.padHeights[1]).toBeCloseTo(natural, 9);
    expect(terrain.height(210, 95)).toBeCloseTo(natural, 6);
  });

  it('lays roads exactly on the ground, level across, within their grade', () => {
    const [road] = terrain.roads;
    if (!road) throw new Error('no road');
    for (let i = 0; i < road.line.count; i++) {
      const x = road.line.x[i] ?? 0;
      const z = road.line.z[i] ?? 0;
      expect(terrain.height(x, z)).toBeCloseTo(road.heights[i] ?? 0, 6);
    }
    const y0 = road.heights[0] ?? 0;
    const yn = road.heights[road.line.count - 1] ?? 0;
    expect(y0).toBeCloseTo(0, 9);
    expect(yn).toBeCloseTo(terrain.padHeights[1] ?? 0, 9);
    for (let i = 1; i < road.line.count; i++) {
      const run = (road.line.s[i] ?? 0) - (road.line.s[i - 1] ?? 0);
      const rise = Math.abs((road.heights[i] ?? 0) - (road.heights[i - 1] ?? 0));
      expect(rise / run).toBeLessThanOrEqual(0.1 + 1e-9);
    }
  });

  it('keeps cuttings and embankments within the slope limit near a road', () => {
    const [road] = terrain.roads;
    if (!road) throw new Error('no road');
    const k = Math.floor(road.line.count / 2);
    const x = road.line.x[k] ?? 0;
    const z = road.line.z[k] ?? 0;
    const y = road.heights[k] ?? 0;
    // Perpendicular offsets beyond the verge (5 m): |h − y| ≤ slope · (d − 5) (+ rounding).
    const dx = (road.line.x[k + 1] ?? 0) - x;
    const dz = (road.line.z[k + 1] ?? 0) - z;
    const len = Math.hypot(dx, dz);
    for (const d of [8, 12, 20]) {
      const h = terrain.height(x - (dz / len) * d, z + (dx / len) * d);
      expect(Math.abs(h - y)).toBeLessThanOrEqual(d - 5 + 1.5);
    }
  });

  it('cuts the river bed below its banks, falling downstream', () => {
    const [river] = terrain.channels;
    if (!river) throw new Error('no channel');
    for (let i = 0; i < river.line.count; i++) {
      const bed = river.beds[i] ?? 0;
      if (i > 0) expect(bed).toBeLessThanOrEqual(river.beds[i - 1] ?? 0);
      // On the bed, up to the smooth-min rounding of the bank tops.
      expect(terrain.height(river.line.x[i] ?? 0, river.line.z[i] ?? 0)).toBeCloseTo(bed, 0);
    }
    // At least depthM below the natural ground beside it, where it isn't in a gorge.
    const k = Math.floor(river.line.count / 2);
    const x = river.line.x[k] ?? 0;
    const z = river.line.z[k] ?? 0;
    expect(river.beds[k] ?? 0).toBeLessThanOrEqual(terrain.naturalHeight(x, z) - 3 + 1e-9);
  });

  it('steps the ground in terrace zones', () => {
    // Inside the core, most samples lie on a flat tread (a multiple of the step).
    let onTread = 0;
    let samples = 0;
    for (let x = -190; x <= -110; x += 4) {
      for (let z = -190; z <= -110; z += 4) {
        const h = terrain.height(x, z);
        const frac = h / 2 - Math.floor(h / 2);
        if (Math.hypot(x + 150, z + 150) > 50) continue;
        samples++;
        if (frac < 0.05 || frac > 0.95) onTread++;
      }
    }
    expect(onTread / samples).toBeGreaterThan(0.5);
  });

  it('blends ground weights that sum to 1: zones, pads, verges and banks', () => {
    const s = createTerrainSample();
    const sumOf = (g: Float64Array): number => g.reduce((a, b) => a + b, 0);
    terrain.sample(-400, 100, s);
    expect(sumOf(s.ground)).toBeCloseTo(1, 9);
    expect(s.ground[1]).toBeCloseTo(1, 6); // the default (channel 1)
    terrain.sample(0, 0, s);
    expect(s.ground[3]).toBeGreaterThan(0.6); // the pad and the road verge
    terrain.sample(-150, -150, s);
    expect(s.ground[0]).toBeCloseTo(0.5, 6); // the zone
    terrain.sample(300, -50, s);
    expect(s.ground[2]).toBeGreaterThan(0.9); // the river bank
    expect(s.height).toBe(terrain.height(300, -50));
  });

  it('measures distances to the roads and the river, ∞ beyond their reach', () => {
    const f = createTerrainFeatures(SPEC);
    expect(f.roadDistanceM.length).toBe(1);
    expect(f.channelDistanceM.length).toBe(1);
    // A control point of the road, and points beside it: the same distance as a brute-force
    // search of the compiled centerline.
    terrain.features(100, 60, f);
    expect(f.roadDistanceM[0]).toBeCloseTo(0, 6);
    const line = terrain.roads[0]?.line;
    if (!line) throw new Error('no road');
    const hit = { distanceM: 0, segment: 0, t: 0, s: 0 };
    for (const [x, z] of [
      [52, 25],
      [140, 90],
      [10, 12],
    ] as const) {
      terrain.features(x, z, f);
      expect(f.roadDistanceM[0]).toBeCloseTo(nearestOnPolyline(line, x, z, hit).distanceM, 6);
    }
    // Far from the road (beyond verge + embankment reach), it has no influence.
    terrain.features(-400, -400, f);
    expect(f.roadDistanceM[0]).toBe(Number.POSITIVE_INFINITY);
    // On the river's line.
    terrain.features(300, -50, f);
    expect(f.channelDistanceM[0]).toBeLessThan(1);
  });
});
