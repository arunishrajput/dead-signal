import { RoadsideSchema } from '@content/schemas/roadside.schema';
import { ROADSIDE_TUNING } from '@content/tuning/roadside';
import { KALAGHAT } from '@content/world/layout';
import { KALAGHAT_ROADSIDE } from '@content/world/roadside';
import { createTerrainFeatures } from '@engine/procgen';
import { describe, expect, it } from 'vitest';
import { planRoads } from './roads';
import { planRoadside } from './roadside';
import { createOpenWorld } from './world-level';

const world = createOpenWorld(KALAGHAT);
const roads = planRoads(world);
const plan = planRoadside(world, roads.milestones, KALAGHAT_ROADSIDE, ROADSIDE_TUNING);
const features = createTerrainFeatures(world.terrain.spec);

/** How far (x, z) is inside the nearest carriageway (positive: on the paved road). */
function onRoadM(x: number, z: number): number {
  world.terrain.features(x, z, features);
  let worst = Number.NEGATIVE_INFINITY;
  world.terrain.roads.forEach((road, j) => {
    const d = features.roadDistanceM[j] ?? Number.POSITIVE_INFINITY;
    worst = Math.max(worst, road.widthM / 2 - d);
  });
  return worst;
}

describe('roadside content', () => {
  it('passes its schema, and every placement names a real road', () => {
    expect(RoadsideSchema.safeParse(KALAGHAT_ROADSIDE).success).toBe(true);
    const ids = new Set(KALAGHAT.roads.map((r) => r.id));
    for (const p of [...KALAGHAT_ROADSIDE.signs, ...KALAGHAT_ROADSIDE.vehicles]) {
      expect(ids.has(p.road)).toBe(true);
    }
    for (const id of [
      ...Object.keys(ROADSIDE_TUNING.poles.roads),
      ...ROADSIDE_TUNING.barriers.roads,
      ...Object.keys(KALAGHAT_ROADSIDE.destinations),
    ]) {
      expect(ids.has(id)).toBe(true);
    }
  });
});

describe('planRoadside (Kalaghat)', () => {
  it('runs a power line along its roads, off every carriageway', () => {
    expect(plan.poles.length).toBeGreaterThan(30);
    for (const pole of plan.poles) {
      expect(onRoadM(pole.x, pole.z)).toBeLessThan(-1);
      expect(Math.abs(pole.y - world.terrain.height(pole.x, pole.z))).toBeLessThan(1e-6);
    }
    // Most consecutive poles carry four wires.
    expect(plan.spans.length).toBeGreaterThan((plan.poles.length - 10) * 4);
    for (const span of plan.spans) {
      const len = Math.hypot(span.b[0] - span.a[0], span.b[2] - span.a[2]);
      expect(len).toBeLessThanOrEqual(ROADSIDE_TUNING.poles.maxSpanM + 2);
      expect(span.sagM).toBeCloseTo(
        ROADSIDE_TUNING.wires.sag *
          Math.hypot(span.b[0] - span.a[0], span.b[1] - span.a[1], span.b[2] - span.a[2]),
        6,
      );
      // Strung at the insulators, about 8 m above the poles' feet.
      expect(span.a[1]).toBeGreaterThan(world.terrain.height(span.a[0], span.a[2]) + 6);
    }
  });

  it('puts the crossarm across the road (the model’s +x along the road’s right)', () => {
    // Consecutive poles on a straight stretch have their arms parallel, wires square to them.
    const [a, b] = plan.spans;
    const pole = plan.poles[0];
    if (!a || !b || !pole) throw new Error('no spans');
    const arm = [Math.cos(pole.yaw), -Math.sin(pole.yaw)];
    const along = [a.b[0] - a.a[0], a.b[2] - a.a[2]];
    const cos =
      Math.abs((arm[0] ?? 0) * (along[0] ?? 0) + (arm[1] ?? 0) * (along[1] ?? 0)) /
      Math.hypot(along[0] ?? 0, along[1] ?? 0);
    expect(cos).toBeLessThan(0.35);
  });

  it('guards the drops with crash barriers that keep off the road', () => {
    expect(plan.barriers.length).toBeGreaterThan(2);
    let checked = 0;
    for (const run of plan.barriers) {
      const n = run.points.length / 3;
      expect(n * ROADSIDE_TUNING.barriers.stepM).toBeGreaterThanOrEqual(
        ROADSIDE_TUNING.barriers.minRunM,
      );
      let drops = 0;
      for (let i = 0; i < n; i++) {
        const x = run.points[i * 3] ?? 0;
        const z = run.points[i * 3 + 2] ?? 0;
        // Outside the paved road, beside it.
        expect(onRoadM(x, z)).toBeLessThan(0);
        const ox = run.outs[i * 2] ?? 0;
        const oz = run.outs[i * 2 + 1] ?? 0;
        expect(Math.hypot(ox, oz)).toBeCloseTo(1, 5);
        const look = ROADSIDE_TUNING.barriers.lookM;
        const beyond = world.terrain.height(x + ox * look, z + oz * look);
        if ((run.points[i * 3 + 1] ?? 0) - beyond > ROADSIDE_TUNING.barriers.dropM) drops++;
        checked++;
      }
      // Each run guards a real drop (its ends extend past it).
      expect(drops).toBeGreaterThan(0);
    }
    expect(checked).toBeGreaterThan(30);
  });

  it('stands every authored sign and vehicle beside its road, facing as asked', () => {
    expect(plan.signs.map((s) => s.def.id)).toEqual(KALAGHAT_ROADSIDE.signs.map((s) => s.id));
    expect(plan.vehicles).toHaveLength(KALAGHAT_ROADSIDE.vehicles.length);
    for (const sign of plan.signs) {
      expect(onRoadM(sign.x, sign.z)).toBeLessThan(0);
      expect(sign.lines.join(' ')).not.toContain('{km}');
    }
    // The junction's route board counts down the highway's length in half kilometres.
    const route = plan.signs.find((s) => s.def.id === 'sign:junction-route');
    expect(route?.lines[0]).toMatch(/^कालाघाट {2}↑ {2}\d+(\.5)?$/);
    for (const v of plan.vehicles) expect(Math.hypot(v.nx, v.nz)).toBeLessThan(0.5);
  });

  it('paints a face on each kilometre stone of a road with a destination', () => {
    const km = roads.milestones.filter((m) => m.km && KALAGHAT_ROADSIDE.destinations[m.road]);
    expect(plan.plaques).toHaveLength(km.length);
    for (const p of plan.plaques) expect(p.lines[2]).toMatch(/^\d+(\.5)?$/);
  });

  it('is deterministic', () => {
    const again = planRoadside(world, roads.milestones, KALAGHAT_ROADSIDE, ROADSIDE_TUNING);
    expect(again.poles).toEqual(plan.poles);
    expect(again.barriers.map((b) => [...b.points])).toEqual(
      plan.barriers.map((b) => [...b.points]),
    );
  });
});
