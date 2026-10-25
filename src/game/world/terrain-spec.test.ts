import { GROUND_MATERIALS } from '@content/schemas/world.schema';
import { KALAGHAT } from '@content/world/layout';
import { createTerrain, createTerrainSample } from '@engine/procgen';
import { describe, expect, it } from 'vitest';
import { groundWeights, terrainSpecOf } from './terrain-spec';

const spec = terrainSpecOf(KALAGHAT);
const terrain = createTerrain(spec);
const channel = (m: (typeof GROUND_MATERIALS)[number]): number => GROUND_MATERIALS.indexOf(m);

describe('groundWeights', () => {
  it('normalizes a mix into GROUND_MATERIALS order', () => {
    expect(groundWeights({ mud: 1, gravel: 3 })).toEqual([0, 0, 0.25, 0.75]);
    expect(groundWeights({ 'forest-floor': 2 })).toEqual([0, 1, 0, 0]);
  });
});

describe('terrainSpecOf', () => {
  it('maps every POI pad in order, and only terrace zones to terraces', () => {
    expect(spec.pads).toHaveLength(KALAGHAT.pois.filter((p) => p.pad).length);
    expect(spec.pads[0]?.center).toEqual([0, 0]);
    expect(spec.terraces).toHaveLength(1);
    expect(spec.terraces[0]?.stepM).toBe(2.2);
  });

  it('takes a seed override', () => {
    expect(spec.seed).toBe(KALAGHAT.seed);
    expect(terrainSpecOf(KALAGHAT, 42).seed).toBe(42);
  });
});

describe('the Kalaghat terrain', () => {
  const poi = (id: string) => {
    const found = KALAGHAT.pois.find((p) => p.id === id);
    if (!found) throw new Error(id);
    return found.position;
  };

  it('puts the chowk at 0 and the relay station at 120 m', () => {
    expect(terrain.height(...poi('poi:bazaar'))).toBeCloseTo(0, 6);
    expect(terrain.height(...poi('poi:relay-station'))).toBeCloseTo(120, 6);
  });

  it('flattens every pad to its height', () => {
    spec.pads.forEach((pad, k) => {
      const h = terrain.padHeights[k] ?? Number.NaN;
      const [x, z] = pad.center;
      // The river may cut a pad's edge (Kaal Ghat); its centre stays.
      expect(terrain.height(x, z), `pad ${k}`).toBeCloseTo(h, 6);
    });
  });

  it('keeps the haveli above the bazaar and the baoli between the haveli and the river', () => {
    const haveli = terrain.height(...poi('poi:haveli'));
    const baoli = terrain.height(...poi('poi:baoli'));
    expect(haveli).toBeGreaterThan(25);
    expect(baoli).toBeLessThan(haveli);
    expect(baoli).toBeGreaterThan(terrain.height(700, 190));
  });

  it('lays every road on the ground, except where the river passes under the bridge', () => {
    const [river] = terrain.channels;
    if (!river) throw new Error('no river');
    const clear = KALAGHAT.river.widthM / 2 + KALAGHAT.river.bankM + 25;
    terrain.roads.forEach((road, r) => {
      for (let i = 0; i < road.line.count; i++) {
        const x = road.line.x[i] ?? 0;
        const z = road.line.z[i] ?? 0;
        let nearRiver = false;
        for (let k = 0; k < river.line.count && !nearRiver; k++) {
          nearRiver = Math.hypot(x - (river.line.x[k] ?? 0), z - (river.line.z[k] ?? 0)) < clear;
        }
        if (nearRiver) continue;
        expect(terrain.height(x, z), `${KALAGHAT.roads[r]?.id} #${i}`).toBeCloseTo(
          road.heights[i] ?? 0,
          6,
        );
      }
    });
  });

  it('holds every road to its grade over 20 m', () => {
    terrain.roads.forEach((road, r) => {
      const max = KALAGHAT.roads[r]?.maxGrade ?? 0;
      let back = 0;
      for (let i = 0; i < road.line.count; i++) {
        while ((road.line.s[i] ?? 0) - (road.line.s[back] ?? 0) > 20) back++;
        const run = (road.line.s[i] ?? 0) - (road.line.s[back] ?? 0);
        if (run < 10) continue;
        const grade = Math.abs((road.heights[i] ?? 0) - (road.heights[back] ?? 0)) / run;
        expect(grade, `${KALAGHAT.roads[r]?.id} at ${i}`).toBeLessThanOrEqual(max + 0.002);
      }
    });
  });

  it('runs the river well below the iron bridge', () => {
    const ghatRoad = terrain.roads[KALAGHAT.roads.findIndex((r) => r.id === 'road:ghat-road')];
    if (!ghatRoad) throw new Error('no ghat road');
    const [bx, bz] = poi('poi:iron-bridge');
    let deck = Number.NaN;
    let best = Number.POSITIVE_INFINITY;
    for (let i = 0; i < ghatRoad.line.count; i++) {
      const d = Math.hypot((ghatRoad.line.x[i] ?? 0) - bx, (ghatRoad.line.z[i] ?? 0) - bz);
      if (d < best) {
        best = d;
        deck = ghatRoad.heights[i] ?? Number.NaN;
      }
    }
    expect(deck - terrain.height(bx, bz)).toBeGreaterThan(6);
  });

  it('rings the valley with high ground, except the SW pass', () => {
    const edge = KALAGHAT.playableHalfExtentM;
    const floor = terrain.height(-300, 100);
    for (const [x, z] of [
      [0, edge],
      [edge, 0],
      [-edge, 0],
      [0, -edge],
      [-edge, edge],
    ] as const) {
      expect(terrain.height(x, z), `${x}, ${z}`).toBeGreaterThan(floor + 80);
    }
    // The highway's pass is low by design (P4.8 bounds hold the player there).
    expect(terrain.height(-edge, -edge)).toBeLessThan(floor + 80);
  });

  it('splats forest floor by default, gravel on verges and mud on the river banks', () => {
    const s = createTerrainSample();
    terrain.sample(-500, 0, s);
    expect(s.ground[channel('forest-floor')]).toBeGreaterThan(0.8);
    const highway = terrain.roads[0];
    const k = Math.floor((highway?.line.count ?? 0) / 2);
    terrain.sample(highway?.line.x[k] ?? 0, highway?.line.z[k] ?? 0, s);
    expect(s.ground[channel('gravel')]).toBeGreaterThan(0.6);
    const [river] = terrain.channels;
    const j = Math.floor((river?.line.count ?? 0) / 2);
    terrain.sample(river?.line.x[j] ?? 0, river?.line.z[j] ?? 0, s);
    expect(s.ground[channel('mud')]).toBeGreaterThan(0.9);
  });
});
