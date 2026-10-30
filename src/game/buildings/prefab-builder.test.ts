import { POI_PREFABS } from '@content/pois';
import { TEST_PREFAB } from '@content/pois/test-prefab';
import type { PoiPrefab } from '@content/schemas/prefab.schema';
import { ASSETS } from '@generated/assets';
import type { BufferGeometry } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildKitPiece } from './kit';
import type { PoiBuild } from './prefab-builder';
import { buildPoi, createBuildStats, disposePoiBuild, runSliced } from './prefab-builder';
import type { PoiOrigin } from './prefab-expand';
import { expandPrefab } from './prefab-expand';

const ORIGIN: PoiOrigin = { x: 36, y: 0, z: -4, yawDeg: -90 };
const BUDGET_MS = 2;

/**
 * A deterministic stand-in for the clock: each step of the wrapped job "costs" `cost(i)` ms of
 * fake time, so slicing doesn't depend on the machine.
 */
function fakeTimed<T>(job: Generator<void, T, void>, cost: (step: number) => number) {
  const clock = { t: 0, last: 0 };
  function* run(): Generator<void, T, void> {
    for (let i = 0; ; i++) {
      const r = job.next();
      clock.last = cost(i);
      clock.t += clock.last;
      if (r.done) return r.value;
      yield;
    }
  }
  return { job: run(), clock, now: () => clock.t };
}

/** 0.05 … 1.25 ms per step, every eleventh 1.6 ms, and step 17 past the whole budget. */
const cost = (i: number): number => {
  if (i === 17) return 2.6;
  if (i % 11 === 0) return 1.6;
  return 0.05 + (1.2 * ((i * 7919) % 1000)) / 1000;
};

/** Drains a job in one go. */
function drain<T>(job: Generator<void, T, void>): T {
  for (;;) {
    const r = job.next();
    if (r.done) return r.value;
  }
}

const triangles = (geometries: Partial<Record<string, BufferGeometry>>): number =>
  Object.values(geometries).reduce((n, g) => n + (g?.getIndex()?.count ?? 0) / 3, 0);

describe('buildPoi', () => {
  it('lists the test prefab under its POI, with props from the registry', () => {
    expect(POI_PREFABS['poi:test']).toBe(TEST_PREFAB);
    for (const p of TEST_PREFAB.props) expect(Object.keys(ASSETS), p.asset).toContain(p.asset);
  });

  it('builds the test prefab in 2 ms slices that overrun by at most one step', () => {
    const stats = createBuildStats();
    const timed = fakeTimed(buildPoi(TEST_PREFAB, ORIGIN, undefined, stats), cost);
    const slices: { ms: number; last: number }[] = [];
    let build: PoiBuild | undefined;
    for (let frame = 0; frame < 1000 && !build; frame++) {
      const before = timed.clock.t;
      const r = runSliced(timed.job, BUDGET_MS, timed.now, stats);
      slices.push({ ms: timed.clock.t - before, last: timed.clock.last });
      if (r.done) build = r.value;
    }
    if (!build) throw new Error('the build never finished');

    const jobs = expandPrefab(TEST_PREFAB, ORIGIN).jobs.length;
    // One piece per step at most: the expansion, a step per piece, one per slot concatenated.
    expect(stats.pieces).toBe(jobs);
    const slots = Object.keys(build.shell).length + Object.keys(build.interior).length;
    expect(stats.steps).toBe(1 + jobs + slots);
    expect(stats.slices).toBe(slices.length);
    expect(slices.length).toBeGreaterThan(Math.ceil(timed.clock.t / BUDGET_MS) - 1);
    // Everything before a slice's last step fitted the budget: a slice overruns by one step.
    for (const s of slices) expect(s.ms - s.last).toBeLessThanOrEqual(BUDGET_MS + 1e-9);
    const over = slices.filter((s) => s.ms > BUDGET_MS + 1e-9);
    // Only a step dearer than guessed (the slice's longest so far, or half the last slice's)
    // overruns: the 2.6 ms one, and a 1.6 ms one after cheap steps can.
    for (const s of over) expect(s.last).toBeGreaterThanOrEqual(1.6);
    expect(over.some((s) => s.last === 2.6)).toBe(true);
    expect(stats.maxStepMs).toBeCloseTo(2.6, 9);
    expect(stats.maxSliceMs).toBeCloseTo(Math.max(...slices.map((s) => s.ms)), 9);
    expect(stats.totalMs).toBeCloseTo(timed.clock.t, 9);
    expect(build.stats).toBe(stats);
    disposePoiBuild(build);
  });

  it('builds on the real clock too (smoke)', () => {
    const stats = createBuildStats();
    const job = buildPoi(TEST_PREFAB, ORIGIN, undefined, stats);
    let done = false;
    for (let frame = 0; frame < 10_000 && !done; frame++) {
      done = runSliced(job, BUDGET_MS, undefined, stats).done;
    }
    expect(done).toBe(true);
    expect(stats.pieces).toBe(expandPrefab(TEST_PREFAB, ORIGIN).jobs.length);
    expect(stats.maxSliceMs).toBeGreaterThan(0);
    expect(stats.totalMs).toBeGreaterThanOrEqual(stats.maxSliceMs);
  });

  it('batches the shell and the interior per slot and collects every collider', () => {
    const build = drain(buildPoi(TEST_PREFAB, ORIGIN));
    const { jobs, colliders: extra } = expandPrefab(TEST_PREFAB, ORIGIN);
    expect(Object.keys(build.shell).sort()).toEqual(
      ['concrete', 'glass', 'masonry', 'metal', 'paint', 'slate', 'tin', 'wood'].sort(),
    );
    // The partition only: plastered both sides and its door's frame, all dry.
    expect(Object.keys(build.interior)).toEqual(['paint', 'wood']);
    for (const g of Object.values(build.interior)) {
      expect(Array.from(g.getAttribute('exposure').array).every((e) => e === 0)).toBe(true);
    }
    expect(triangles(build.shell) + triangles(build.interior)).toBe(build.stats.triangles);
    const pieceBoxes = jobs.reduce((n, j) => n + buildKitPiece(j.spec).colliders.length, 0);
    // The props' boxes: five of six (the lantern has none); no extra boxes.
    expect(extra).toHaveLength(5);
    expect(build.colliders).toHaveLength(pieceBoxes + 5);
    expect(build.stats.colliders).toBe(build.colliders.length);
    expect(build.rooms).toHaveLength(3);
    expect(build.doors.map((d) => d.id)).toEqual([
      'poi:test/door:house-front',
      'poi:test/door:house-0-p0-0',
      'poi:test/door:house-1-right-0',
      'poi:test/door:house-1-front-0',
      'poi:test/door:shop-back',
    ]);
    // The shell's box holds every room.
    for (const room of build.rooms) {
      for (let k = 0; k < 3; k++) {
        expect(room.min[k]).toBeGreaterThanOrEqual((build.bounds.min[k] ?? 0) - 1e-6);
        expect(room.max[k]).toBeLessThanOrEqual((build.bounds.max[k] ?? 0) + 1e-6);
      }
    }
    // Turned −90°: the plot's fronts (POI +z) face world −x, its width runs along world +z.
    expect(build.bounds.max[0]).toBeGreaterThan(ORIGIN.x);
    expect(build.bounds.min[0]).toBeLessThan(ORIGIN.x - 6);
    expect(build.bounds.max[2] - build.bounds.min[2]).toBeGreaterThan(20);
    expect(build.markers.front?.position[0]).toBeCloseTo(ORIGIN.x - 10, 6);
    disposePoiBuild(build);
  });

  it('names the prefab and the piece when the kit refuses one', () => {
    // Past the schema (which would catch it): a door wider than its wall.
    const bad: PoiPrefab = {
      ...TEST_PREFAB,
      pieces: [
        {
          id: 'gate',
          spec: { kind: 'wall', width: 1, openings: [{ kind: 'door', x: 0.5, width: 1 }] },
          position: [0, 0, 8],
          yawDeg: 0,
          interior: false,
        },
      ],
    };
    expect(() => drain(buildPoi(bad, ORIGIN))).toThrow(
      /\[prefab\] prefab:test piece gate: \[kit\] wall opening 0 runs past the wall's end/,
    );
  });

  it('refuses rooms off the right angles before building anything', () => {
    const job = buildPoi(TEST_PREFAB, { ...ORIGIN, yawDeg: 30 });
    expect(() => job.next()).toThrow(/multiple of 90°/);
  });
});
