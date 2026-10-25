import { ROAD_TUNING } from '@content/tuning/roads';
import { KALAGHAT } from '@content/world/layout';
import { createTerrainFeatures, nearestOnPolyline } from '@engine/procgen';
import { describe, expect, it } from 'vitest';
import { planRoads } from './roads';
import { createOpenWorld } from './world-level';

const world = createOpenWorld(KALAGHAT);
const plan = planRoads(world);
const roadIndex = (id: string): number => KALAGHAT.roads.findIndex((r) => r.id === id);

describe('planRoads (Kalaghat)', () => {
  it('lays a ribbon for every kind with a look, in pieces per chunk', () => {
    const kinds = plan.ribbons.map((r) => r.kind).sort();
    expect(kinds).toEqual(['drive', 'highway', 'lane', 'service']);
    for (const { pieces } of plan.ribbons) {
      const keys = new Set(pieces.map((p) => `${p.cx},${p.cz}`));
      expect(keys.size).toBe(pieces.length);
      for (const p of pieces) {
        expect(p.cx).toBeGreaterThanOrEqual(0);
        expect(p.cz).toBeLessThan(32);
      }
    }
  });

  it('sits the paved surface just above the graded ground, crowned at the centre', () => {
    const { liftM, crossFall } = ROAD_TUNING.ribbon;
    let checked = 0;
    for (const { pieces } of plan.ribbons) {
      for (const p of pieces) {
        for (let v = 0; v < p.edges.length; v++) {
          // The paved part only; margins can hang over a cutting's foot.
          if ((p.edges[v] ?? 0) < 0) continue;
          const x = p.positions[v * 3] ?? 0;
          const y = p.positions[v * 3 + 1] ?? 0;
          const z = p.positions[v * 3 + 2] ?? 0;
          const above = y - world.terrain.height(x, z);
          const crown = crossFall * (p.edges[v] ?? 0);
          // A few cm of slack: the ground under the ribbon follows the nearest centerline point,
          // the ribbon its own cross-section (they part slightly on curves and at junctions).
          expect(above).toBeGreaterThan(liftM + crown - 0.06);
          expect(above).toBeLessThan(liftM + crown + 0.06);
          checked++;
        }
      }
    }
    expect(checked).toBeGreaterThan(5000);
  });

  it('leaves a gap over the river at the iron bridge', () => {
    const lanes = plan.ribbons.find((r) => r.kind === 'lane');
    let near = 0;
    for (const p of lanes?.pieces ?? []) {
      for (let v = 0; v < p.positions.length; v += 3) {
        const x = p.positions[v] ?? 0;
        const z = p.positions[v + 2] ?? 0;
        if (Math.hypot(x - 380, z + 250) < 6) near++;
      }
    }
    expect(near).toBe(0);
  });

  it('stops a later road inside an earlier one at a junction', () => {
    // The mandir lane leaves the highway at (−60, −270).
    const highway = roadIndex('road:highway');
    const features = createTerrainFeatures(world.terrain.spec);
    const lanes = plan.ribbons.find((r) => r.kind === 'lane');
    const half = (KALAGHAT.roads[highway]?.widthM ?? 0) / 2;
    let deepest = Number.POSITIVE_INFINITY;
    for (const p of lanes?.pieces ?? []) {
      for (let v = 0; v < p.positions.length; v += 3) {
        const x = p.positions[v] ?? 0;
        const z = p.positions[v + 2] ?? 0;
        if (Math.hypot(x + 60, z + 270) > 15) continue;
        world.terrain.features(x, z, features);
        deepest = Math.min(deepest, features.roadDistanceM[highway] ?? Number.POSITIVE_INFINITY);
      }
    }
    // Strip ends can reach one 2 m step (plus the lane's half width at an angle) further in.
    expect(deepest).toBeGreaterThan(half - ROAD_TUNING.ribbon.junctionOverlapM - 4);
    expect(deepest).toBeLessThan(half);
  });

  it('sets milestones along the highway: a kilometre stone every fifth, on the right verge', () => {
    const highway = world.terrain.roads[roadIndex('road:highway')];
    if (!highway) throw new Error('no highway');
    const m = ROAD_TUNING.milestones;
    const expected = Math.floor((highway.line.lengthM - m.spacingM / 2) / m.spacingM);
    expect(plan.milestones.length).toBeGreaterThanOrEqual(expected - 2);
    expect(plan.milestones.length).toBeLessThanOrEqual(expected);
    // Kilometre stones stand at whole kilometres from the road's start.
    const km = plan.milestones.filter((stone) => stone.km);
    expect(km.length).toBeGreaterThan(0);
    for (const stone of km) {
      const s = highway.line.lengthM - stone.toEndM;
      expect(s % (m.spacingM * m.kmEvery)).toBeCloseTo(0, 6);
    }
    const hit = { distanceM: 0, segment: 0, t: 0, s: 0 };
    for (const stone of plan.milestones) {
      const d = nearestOnPolyline(highway.line, stone.x, stone.z, hit).distanceM;
      const depth = stone.km ? m.km.depthM : m.small.depthM;
      expect(d).toBeCloseTo(highway.widthM / 2 + m.offsetM + depth / 2, 1);
      expect(stone.y).toBeCloseTo(world.terrain.height(stone.x, stone.z), 6);
      expect(stone.toEndM).toBeGreaterThan(0);
    }
  });

  it('lines the tight curves with alternating kerb blocks beside the paved edge', () => {
    expect(plan.kerbs.length).toBeGreaterThan(50);
    const paints = new Set(plan.kerbs.map((k) => k.paint));
    expect(paints).toEqual(new Set([0, 1]));
    const lines = world.terrain.roads;
    const hit = { distanceM: 0, segment: 0, t: 0, s: 0 };
    for (const kerb of plan.kerbs) {
      let best = Number.POSITIVE_INFINITY;
      let width = 0;
      for (const road of lines) {
        const d = nearestOnPolyline(road.line, kerb.x, kerb.z, hit).distanceM;
        if (d < best) {
          best = d;
          width = road.widthM;
        }
      }
      const k = ROAD_TUNING.kerbs;
      // Beside the paved edge (a little closer on the outside of a curve's chord).
      expect(best).toBeGreaterThan(width / 2);
      expect(best).toBeLessThan(width / 2 + k.offsetM + k.blockM.width + 0.3);
    }
  });

  it('is deterministic', () => {
    const again = planRoads(createOpenWorld(KALAGHAT));
    expect(again.milestones).toEqual(plan.milestones);
    expect(again.kerbs.length).toBe(plan.kerbs.length);
    expect(again.ribbons[0]?.pieces[0]?.positions).toEqual(plan.ribbons[0]?.pieces[0]?.positions);
  });
});
