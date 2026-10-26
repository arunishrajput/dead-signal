import { ROADSIDE_TUNING } from '@content/tuning/roadside';
import { STREETLIGHT_TUNING } from '@content/tuning/streetlights';
import { KALAGHAT } from '@content/world/layout';
import { KALAGHAT_ROADSIDE } from '@content/world/roadside';
import { describe, expect, it } from 'vitest';
import { planRoads } from './roads';
import { planRoadside } from './roadside';
import {
  arcLengthAt,
  burnsAt,
  createStreetlightController,
  planStreetlights,
  stateOf,
} from './streetlights';
import { createOpenWorld } from './world-level';

const world = createOpenWorld(KALAGHAT);
const roads = planRoads(world);
const plan = planRoadside(world, roads.milestones, KALAGHAT_ROADSIDE, ROADSIDE_TUNING);
const lamps = planStreetlights(world, plan.poles, STREETLIGHT_TUNING);
const highway = world.terrain.roads[KALAGHAT.roads.findIndex((r) => r.id === 'road:highway')];

describe('streetlights', () => {
  it('hangs lamps on the highway poles by the junction and on the way into the bazaar', () => {
    expect(lamps.length).toBeGreaterThan(12);
    expect(lamps.length).toBeLessThan(30);
    const length = highway?.line.lengthM ?? 0;
    const junction = lamps.filter((l) => l.s <= 160);
    const bazaar = lamps.filter((l) => l.s >= length - 520);
    expect(junction.length).toBeGreaterThanOrEqual(3);
    expect(bazaar.length).toBeGreaterThanOrEqual(10);
    expect(junction.length + bazaar.length).toBe(lamps.length);
  });

  it('reaches each lamp out over the road, at the bracket’s height above the pole', () => {
    for (const l of lamps) {
      expect(Math.hypot(l.out[0], l.out[1])).toBeCloseTo(1, 6);
      const b = STREETLIGHT_TUNING.bracket;
      expect(l.head[1] - l.pole[1]).toBeCloseTo(b.heightM + b.riseM, 6);
      // The head is nearer the road's centre than the pole is.
      if (!highway) continue;
      const near = (x: number, z: number) => {
        const s = arcLengthAt(highway, x, z);
        let best = Number.POSITIVE_INFINITY;
        for (let i = 0; i < highway.line.count; i++) {
          if (Math.abs((highway.line.s[i] ?? 0) - s) > 20) continue;
          best = Math.min(
            best,
            Math.hypot((highway.line.x[i] ?? 0) - x, (highway.line.z[i] ?? 0) - z),
          );
        }
        return best;
      };
      expect(near(l.head[0], l.head[2])).toBeLessThan(near(l.pole[0], l.pole[2]));
    }
  });

  it('is deterministic, with some lamps dead, some failing or buzzing, most of them lit', () => {
    const again = planStreetlights(world, plan.poles, STREETLIGHT_TUNING);
    expect(again).toEqual(lamps);
    const count = (state: string) => lamps.filter((l) => l.state === state).length;
    expect(count('dead')).toBeGreaterThan(0);
    expect(count('failing') + count('buzz')).toBeGreaterThan(0);
    expect(count('dead')).toBeLessThan(lamps.length / 2);
    expect(stateOf(3, { dead: 1, failing: 0, buzz: 0, salt: 1 })).toBe('dead');
    expect(stateOf(3, { dead: 0, failing: 0, buzz: 0, salt: 1 })).toBe('steady');
  });
});

describe('streetlight controller', () => {
  const fake = () => {
    const log: number[] = [];
    const handles = lamps.map((l, i) => ({
      on: l.state !== 'dead',
      setOn(on: boolean) {
        this.on = on;
      },
      die() {
        this.on = false;
        log.push(i);
      },
    }));
    return { handles, log };
  };

  it('puts the lit lamps near a point out one by one, the farthest first', () => {
    const { handles, log } = fake();
    const c = createStreetlightController(lamps, handles);
    const target = lamps.at(-1);
    if (!target) throw new Error('no lamps');
    const [x, , z] = target.head;
    const queued = c.dieToward(x, z, { radiusM: 200, intervalS: 0.5 });
    const lit = lamps.filter(
      (l, i) => handles[i]?.on && Math.hypot(l.head[0] - x, l.head[2] - z) <= 200,
    ).length;
    expect(queued).toBe(lit);
    c.update(0.01);
    expect(log).toHaveLength(1);
    c.update(0.3);
    expect(log).toHaveLength(1);
    for (let t = 0; t < 30; t += 0.1) c.update(0.1);
    expect(c.pending).toBe(0);
    expect(log).toHaveLength(lit);
    const distances = log.map((i) => {
      const l = lamps[i];
      return l ? Math.hypot(l.head[0] - x, l.head[2] - z) : 0;
    });
    for (let k = 1; k < distances.length; k++) {
      expect(distances[k]).toBeLessThanOrEqual(distances[k - 1] as number);
    }
    // The nearest lamp goes last.
    expect(distances.at(-1)).toBeLessThan(1);
  });

  it('relights all but the dead-by-design lamps', () => {
    const { handles } = fake();
    const c = createStreetlightController(lamps, handles);
    for (const h of handles) h.on = false;
    c.revive();
    lamps.forEach((l, i) => {
      expect(handles[i]?.on).toBe(l.state !== 'dead');
    });
  });
});

describe('streetlight schedule', () => {
  const sch = STREETLIGHT_TUNING.schedule;
  it('burns from a staggered dusk to dawn', () => {
    const ons = lamps.map((l) => {
      let m = sch.onMin - 1;
      while (!burnsAt(m, l.seed, sch)) m += 0.25;
      return m;
    });
    expect(Math.min(...ons)).toBeGreaterThanOrEqual(sch.onMin);
    expect(Math.max(...ons)).toBeLessThanOrEqual(sch.onMin + sch.staggerMin);
    expect(Math.max(...ons) - Math.min(...ons)).toBeGreaterThan(sch.staggerMin / 3);
    for (const l of lamps) {
      expect(burnsAt(0, l.seed, sch)).toBe(true);
      expect(burnsAt(sch.offMin - 1, l.seed, sch)).toBe(true);
      expect(burnsAt(sch.offMin, l.seed, sch)).toBe(false);
      expect(burnsAt(12 * 60, l.seed, sch)).toBe(false);
    }
  });
});
