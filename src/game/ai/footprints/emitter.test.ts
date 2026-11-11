import type { FootprintsTuning } from '@content/tuning/footprints';
import { FOOTPRINTS_TUNING } from '@content/tuning/footprints';
import type { SurfaceId } from '@content/world/surfaces';
import { createScheduler } from '@engine/core/scheduler';
import { describe, expect, it } from 'vitest';
import type { CreatureSim } from '../creature';
import { createCreatureSim } from '../creature';
import type { GroundProbe } from './emitter';
import { createFootprintEmitter } from './emitter';
import { createFootprintsSystem } from './footprints.system';
import { stepLength } from './stride';
import type { FootprintView } from './trail';
import { createFootprintTrail, createFootprintView, LEFT_FOOT, RIGHT_FOOT } from './trail';

const T: FootprintsTuning = FOOTPRINTS_TUNING;

/** Flat ground at y = 0 everywhere. */
const flat: GroundProbe = (_x, _y, _z, out) => {
  out.y = 0;
  out.nx = 0;
  out.ny = 1;
  out.nz = 0;
  return true;
};

type Setup = {
  surface?: (x: number, z: number) => SurfaceId | null;
  wetness?: number;
  probe?: GroundProbe;
  cap?: number;
};

function setup(o: Setup = {}) {
  const trail = createFootprintTrail(512, T.fade, o.cap ?? 512);
  const emitter = createFootprintEmitter({
    trail,
    tuning: T,
    probe: o.probe ?? flat,
    surfaceAt: o.surface ?? (() => 'mud'),
    wetness: () => o.wetness ?? 1,
  });
  return { trail, emitter };
}

/** A near, upright creature at (x, z) moving at `speedMps`. */
function creature(x = 0, z = 0, speedMps = 1.4): CreatureSim {
  const sim = createCreatureSim('creature:chudail-1', 'chudail');
  sim.lod = 'near';
  sim.mover.x = x;
  sim.mover.z = z;
  sim.mover.speedMps = speedMps;
  return sim;
}

/** Walks `sim` along (dirX, dirZ) at its speed for `seconds` at 60 Hz, stepping the emitter. */
function walk(
  emitter: ReturnType<typeof setup>['emitter'],
  sim: CreatureSim,
  dirX: number,
  dirZ: number,
  seconds: number,
  startS = 0,
): number {
  const dt = 1 / 60;
  const n = Math.round(seconds * 60);
  const list = [sim];
  for (let i = 0; i < n; i++) {
    sim.mover.x += dirX * sim.mover.speedMps * dt;
    sim.mover.z += dirZ * sim.mover.speedMps * dt;
    emitter.step(list, startS + (i + 1) * dt);
  }
  return startS + n * dt;
}

function prints(trail: ReturnType<typeof setup>['trail']): FootprintView[] {
  const out: FootprintView[] = [];
  for (let i = 0; i < trail.count; i++) out.push(trail.read(i, createFootprintView()));
  return out;
}

describe('the footprint emitter (P13.8)', () => {
  it('lays one print per step of travel, feet alternating, toes pointing back', () => {
    const { trail, emitter } = setup();
    const sim = creature();
    emitter.step([sim], 0);
    // East (+x) for 10 s at 1.4 m/s: 14 m.
    walk(emitter, sim, 1, 0, 10);
    const all = prints(trail);
    const step = stepLength(1.4, T.step);
    expect(all.length).toBe(1 + Math.floor((14 - T.firstStepM) / step));
    for (let i = 1; i < all.length; i++) {
      const a = all[i - 1] as FootprintView;
      const b = all[i] as FootprintView;
      expect(b.x - a.x).toBeCloseTo(step, 2);
      expect(b.foot).not.toBe(a.foot);
    }
    expect(all[0]?.foot).toBe(LEFT_FOOT);
    expect(all[0]?.x).toBeCloseTo(T.firstStepM, 2);
    for (const p of all) {
      // Toes point west (−x), opposite to her travel; her left foot is north of her line (facing
      // east, left is −z… the pose convention: forward (−sin yaw, −cos yaw), left (−cos, sin)).
      expect(-Math.sin(p.yawRad)).toBeCloseTo(-1);
      expect(Math.abs(p.z)).toBeCloseTo(T.lateralM);
      expect(Math.sign(p.z)).toBe(p.foot === LEFT_FOOT ? -1 : 1);
      expect(p.y).toBe(0);
      expect(p.strength).toBe(1);
    }
    expect(emitter.stats.emitted).toBe(all.length);
  });

  it('steps longer when she runs', () => {
    const { trail, emitter } = setup();
    const sim = creature(0, 0, 5.8);
    emitter.step([sim], 0);
    walk(emitter, sim, 0, 1, 5);
    const all = prints(trail);
    expect(all.length).toBe(1 + Math.floor((29 - T.firstStepM) / stepLength(5.8, T.step)));
    expect((all[2]?.z ?? 0) - (all[1]?.z ?? 0)).toBeCloseTo(stepLength(5.8, T.step), 2);
  });

  it('lays nothing on dry forest floor, stone or a road, and counts why', () => {
    const dry = setup({ surface: () => 'dirt', wetness: 0.1 });
    const a = creature();
    dry.emitter.step([a], 0);
    walk(dry.emitter, a, 1, 0, 5);
    expect(dry.trail.count).toBe(0);
    expect(dry.emitter.stats.refused.dry).toBeGreaterThan(5);

    const stone = setup({ surface: () => 'stone' });
    const b = creature();
    stone.emitter.step([b], 0);
    walk(stone.emitter, b, 1, 0, 5);
    expect(stone.trail.count).toBe(0);
    expect(stone.emitter.stats.refused.surface).toBeGreaterThan(5);

    const road = setup({ surface: (x) => (x > 3 ? null : 'mud') });
    const c = creature();
    road.emitter.step([c], 0);
    walk(road.emitter, c, 1, 0, 5);
    const xs = prints(road.trail).map((p) => p.x);
    expect(xs.length).toBeGreaterThan(2);
    expect(Math.max(...xs)).toBeLessThanOrEqual(3);
  });

  it('lays nothing where the probe finds no ground, and puts prints on the ground it finds', () => {
    const slope: GroundProbe = (x, _y, _z, out) => {
      out.y = x * 0.2;
      out.nx = -0.196;
      out.ny = 0.981;
      out.nz = 0;
      return x < 4;
    };
    const { trail, emitter } = setup({ probe: slope });
    const sim = creature();
    emitter.step([sim], 0);
    walk(emitter, sim, 1, 0, 5);
    const all = prints(trail);
    for (const p of all) {
      expect(p.y).toBeCloseTo(p.x * 0.2);
      expect(p.nx).toBeCloseTo(-0.196);
      expect(p.x).toBeLessThan(4);
    }
    expect(emitter.stats.refused.ground).toBeGreaterThan(0);
  });

  it('leaves no prints from far creatures, the crawl, or a jump (spawn, teleport)', () => {
    const { trail, emitter } = setup();
    const far = creature();
    far.lod = 'far';
    emitter.step([far], 0);
    walk(emitter, far, 1, 0, 3);
    expect(trail.count).toBe(0);

    const crawler = creature();
    crawler.gait = 'crawl';
    emitter.step([crawler], 0);
    walk(emitter, crawler, 1, 0, 3);
    expect(trail.count).toBe(0);

    const sim = creature();
    emitter.step([sim], 0);
    sim.mover.x = 50;
    emitter.step([sim], 0.1);
    expect(trail.count).toBe(0);
    // She walks on from there: the first print comes a first step on.
    walk(emitter, sim, 1, 0, 1, 0.1);
    expect(trail.count).toBe(1 + Math.floor((1.4 - T.firstStepM) / stepLength(1.4, T.step)));
    expect(trail.read(0, createFootprintView()).x).toBeCloseTo(50 + T.firstStepM, 2);
  });

  it('keeps walks apart per creature and forgets the ones that went', () => {
    const { trail, emitter } = setup();
    const a = creature(0, 0);
    const b = { ...creature(0, 20), id: 'creature:chudail-2' } as CreatureSim;
    emitter.step([a, b], 0);
    const dt = 1 / 60;
    for (let i = 0; i < 120; i++) {
      a.mover.x += 1.4 * dt;
      b.mover.x -= 1.4 * dt;
      emitter.step([a, b], (i + 1) * dt);
    }
    const all = prints(trail);
    const nearA = all.filter((p) => Math.abs(p.z) < 1);
    const nearB = all.filter((p) => Math.abs(p.z - 20) < 1);
    expect(nearA.length).toBe(nearB.length);
    expect(nearA.length + nearB.length).toBe(all.length);
    // b walked west: its toes point east.
    for (const p of nearB) expect(-Math.sin(p.yawRad)).toBeCloseTo(1);
  });

  it('holds no more than the cap, overwriting the oldest', () => {
    const { trail, emitter } = setup({ cap: 48 });
    const sim = creature();
    emitter.step([sim], 0);
    walk(emitter, sim, 1, 0, 60);
    expect(emitter.stats.emitted).toBeGreaterThan(100);
    expect(trail.count).toBe(48);
    // The newest ones remain.
    expect(trail.read(47, createFootprintView()).x).toBeGreaterThan(80);
  });

  it('lays a debug line as if she walked it', () => {
    const { trail, emitter } = setup({ surface: (x) => (x < 5 ? 'mud' : 'stone') });
    const laid = emitter.walkLine(0, 0, 10, 0, 1.4, () => 0, 3);
    const all = prints(trail);
    expect(laid).toBe(all.length);
    expect(all.length).toBe(1 + Math.floor((5 - T.firstStepM) / stepLength(1.4, T.step)));
    expect(all[0]?.foot).toBe(LEFT_FOOT);
    expect(all[1]?.foot).toBe(RIGHT_FOOT);
    expect(all[0]?.atS).toBe(3);
    expect(emitter.walkLine(0, 0, 0, 0, 1.4, () => 0, 3)).toBe(0);
  });
});

describe('ai.footprints (the system)', () => {
  it('runs after locomotion, lays prints as she moves and lets them fade away', () => {
    const { trail, emitter } = setup();
    const clock = { nowS: 0 };
    const sim = creature();
    const system = createFootprintsSystem({ creatures: () => [sim], emitter, trail, clock });
    expect(system.phase).toBe('update');
    expect(system.order).toBeGreaterThan(-1);
    const scheduler = createScheduler();
    scheduler.register(system);
    for (let i = 0; i < 120; i++) {
      sim.mover.x += 1.4 / 60;
      scheduler.frame(1 / 60);
    }
    expect(clock.nowS).toBeCloseTo(2, 1);
    const laid = trail.count;
    expect(laid).toBeGreaterThan(2);
    // She stops; the prints outlive their fade and go.
    sim.mover.speedMps = 0;
    clock.nowS += T.fade.inS + T.fade.holdS + T.fade.outS;
    scheduler.frame(1 / 60);
    expect(trail.count).toBe(0);
  });
});
