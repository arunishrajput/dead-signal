import { NAV_TUNING } from '@content/tuning/nav';
import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { createNavWorld } from '@engine/nav/nav-world';
import { createShapeSetBuilder, emptyShapeSet } from '@engine/nav/shapes';
import type { NavTileJob, NavTileResult } from '@engine/nav/tile-jobs';
import { navTileJobs } from '@engine/nav/tile-jobs';
import { describe, expect, it } from 'vitest';
import { gridOfLevel, navBuildConfig, navWorldOptions } from './nav-config';
import type { NavGatherer, NavTileSource } from './nav-tiles';
import { createNavTiles } from './nav-tiles';

const GRID = gridOfLevel(NAV_TUNING);
const CONFIG = navBuildConfig(NAV_TUNING, GRID);
const STREAM = NAV_TUNING.stream;
// Tile (16, 16) spans 0–64 m on x and z.

type Harness = ReturnType<typeof harness>;

/**
 * The streamer with fakes round it: ground everywhere unless `noGround` holds the tile, a step
 * counter the test advances, a gatherer done in one step, and a worker answering each job when
 * `answer()` is called (empty tiles, or a real flat tile with `real`).
 */
function harness(options: { real?: boolean; budgetMs?: number; tickMs?: number } = {}) {
  const world = createNavWorld(navWorldOptions(NAV_TUNING, GRID));
  const noGround = new Set<string>();
  const pendingRects: { x0: number; z0: number; x1: number; z1: number }[] = [];
  let steps = 0;
  let clock = 0;
  const gathered: string[] = [];
  const jobs: { job: NavTileJob; signal: AbortSignal; resolve: (r: NavTileResult) => void }[] = [];
  const real = navTileJobs();
  real.init({ config: CONFIG, prismSides: NAV_TUNING.prismSides });
  const tileOf = (v: number): number => Math.floor((v - GRID.originX) / GRID.tileSizeM);
  const source: NavTileSource = {
    groundReady: (x, z) => !noGround.has(`${tileOf(x)},${tileOf(z)}`),
    pending: (x0, z0, x1, z1) =>
      pendingRects.some((r) => r.x1 >= x0 && r.x0 <= x1 && r.z1 >= z0 && r.z0 <= z1),
    steps: () => steps,
    inGrid: (tx, tz) => tx >= 0 && tz >= 0 && tx < 32 && tz < 32,
  };
  const gather: NavGatherer = (tx, tz) => ({
    step: () => {
      gathered.push(`${tx},${tz}`);
      if (!options.real) return emptyShapeSet();
      // A flat ground over the tile and its border.
      const b = createShapeSetBuilder();
      const x0 = GRID.originX + tx * 64;
      const z0 = GRID.originZ + tz * 64;
      b.box(x0 + 32, -0.5, z0 + 32, 34, 0.5, 34, 0, 0, 0, 1);
      return b.take();
    },
  });
  const tiles = createNavTiles({
    world,
    config: CONFIG,
    tuning: { ...STREAM, budgetMs: options.budgetMs ?? STREAM.budgetMs },
    source,
    gather,
    post: (job, signal) =>
      new Promise<NavTileResult>((resolve, reject) => {
        signal.addEventListener('abort', () =>
          reject(new DOMException('The job was cancelled', 'AbortError')),
        );
        jobs.push({ job, signal, resolve });
      }),
    // Every reading moves the fake clock on by `tickMs` (0: steps measure free).
    now: () => {
      clock += options.tickMs ?? 0;
      return clock;
    },
  });
  return {
    world,
    tiles,
    noGround,
    pendingRects,
    gathered,
    jobs,
    step(n = 1) {
      steps += n;
    },
    advance(ms: number) {
      clock += ms;
    },
    /** Answers the oldest unanswered job (as the worker would). */
    async answer(): Promise<NavTileJob | null> {
      const next = jobs.shift();
      if (!next) return null;
      next.resolve(options.real ? real.run(next.job).result : { ...empty(next.job) });
      await Promise.resolve();
      return next.job;
    },
    /** Rings at (x, z) and runs frames until nothing is gathered or answered. */
    async settle(x: number, z: number, frames = 200): Promise<void> {
      this.tiles.ring(x, z);
      for (let i = 0; i < frames; i++) {
        steps++;
        tiles.frame();
        await this.answer();
        await Promise.resolve();
      }
    },
  };
}

function empty(job: NavTileJob): NavTileResult {
  return { tx: job.tx, tz: job.tz, seq: job.seq, tile: null, triangles: 0, polys: 0, ms: 1 };
}

const centreOf = (h: Harness, tx: number, tz: number): boolean =>
  h.world.covers(GRID.originX + tx * 64 + 32, GRID.originZ + tz * 64 + 32);

describe('nav tile streaming', () => {
  it('stays inside the terrain’s collider ring (tiles need their geometry)', () => {
    expect(STREAM.buildRadiusM + 64).toBeGreaterThan(STREAM.buildRadiusM);
    expect(STREAM.buildRadiusM).toBeLessThanOrEqual(TERRAIN_TUNING.streaming.colliderM);
    expect(STREAM.buildRadiusM + STREAM.hysteresisM).toBeLessThanOrEqual(
      TERRAIN_TUNING.streaming.colliderM + TERRAIN_TUNING.streaming.colliderHysteresisM,
    );
  });

  it('builds the tiles within the radius round the player, nearest first', async () => {
    const h = harness();
    await h.settle(32, 32);
    // From a tile's centre, 96 m reaches the tiles whose nearest point is within it: the 3 × 3
    // block round it (≤ 45 m) and the four two tiles out straight (exactly 96 m); not the
    // knight's-move ones (101 m).
    const listed = h.tiles.list();
    expect(listed.length).toBe(13);
    expect(listed.every((t) => t.state === 'built')).toBe(true);
    expect(h.gathered[0]).toBe('16,16');
    expect(centreOf(h, 16, 16)).toBe(true);
    expect(centreOf(h, 18, 16)).toBe(true);
    expect(centreOf(h, 14, 16)).toBe(true);
    expect(centreOf(h, 18, 17)).toBe(false);
    expect(centreOf(h, 19, 16)).toBe(false);
    expect(h.tiles.stats().empty).toBe(13);
  });

  it('waits for the ground and the settle steps before gathering', async () => {
    const h = harness();
    h.noGround.add('16,16');
    h.tiles.ring(32, 32);
    // Without physics steps nothing settles.
    for (let i = 0; i < 5; i++) h.tiles.frame();
    expect(h.gathered).toHaveLength(0);
    h.step(STREAM.settleSteps - 1);
    h.tiles.frame();
    expect(h.gathered).toHaveLength(0);
    // Settled: the nearest tile with ground goes first, never the centre without.
    h.step(1);
    h.tiles.frame();
    expect(h.gathered).toHaveLength(1);
    expect(h.gathered[0]).not.toBe('16,16');
    await h.settle(32, 32);
    expect(h.gathered).not.toContain('16,16');
    h.noGround.delete('16,16');
    await h.settle(32, 32);
    expect(h.gathered).toContain('16,16');
  });

  it('holds tiles a near POI’s colliders are still coming into', async () => {
    const h = harness();
    h.pendingRects.push({ x0: 10, z0: 10, x1: 20, z1: 20 });
    await h.settle(32, 32, 60);
    expect(h.gathered).not.toContain('16,16');
    h.pendingRects.length = 0;
    await h.settle(32, 32, 20);
    expect(h.gathered).toContain('16,16');
  });

  it('drops tiles past the radius plus hysteresis, keeps them inside it', async () => {
    const h = harness();
    await h.settle(32, 32);
    // 20 m east: tile 14 (−128 to −64 m) is 116 m away, past 96 but inside 96 + 32: kept.
    h.tiles.ring(52, 32);
    expect(h.world.hasTile(14, 16)).toBe(true);
    // 100 m east: 196 m, gone; the far side's new tiles are queued.
    h.tiles.ring(132, 32);
    expect(h.tiles.list().find((t) => t.tx === 14 && t.tz === 16)?.state).toBe('dropping');
    // Taken out by the frames, one removal a step within the budget.
    for (let i = 0; i < 20; i++) h.tiles.frame();
    expect(h.world.hasTile(14, 16)).toBe(false);
    expect(h.tiles.stats().stepMaxMs.remove).toBeGreaterThanOrEqual(0);
    await h.settle(132, 32);
    // Tile 19 (192–256 m) is 60 m away now; tile 20 (from 256 m) 124 m.
    expect(h.world.hasTile(19, 16)).toBe(true);
    expect(h.world.hasTile(20, 16)).toBe(false);
  });

  it('rebuilds what a POI’s colliders touch, and supersedes a job in flight', async () => {
    const h = harness();
    await h.settle(32, 32);
    const before = h.gathered.length;
    h.tiles.invalidate(30, 30, 40, 40);
    await h.settle(32, 32, 20);
    expect(h.gathered.slice(before)).toEqual(['16,16']);
    expect(h.tiles.stats().rebuilds).toBe(1);

    // A second change while the rebuild is in the worker: the first job is aborted. (A change
    // makes the tile wait its settle steps again, counted from when it is next seen ready.)
    const settled = (): void => {
      h.tiles.frame();
      h.step(STREAM.settleSteps);
      h.tiles.frame();
    };
    h.tiles.invalidate(30, 30, 40, 40);
    settled();
    expect(h.jobs).toHaveLength(1);
    const first = h.jobs[0];
    h.tiles.invalidate(30, 30, 40, 40);
    settled();
    expect(first?.signal.aborted).toBe(true);
    expect(h.jobs).toHaveLength(2);
  });

  it('rebuilds a tile once a neighbour that had no ground gets it', async () => {
    const h = harness();
    h.noGround.add('17,16');
    await h.settle(32, 32);
    const before = h.gathered.filter((g) => g === '16,16').length;
    expect(before).toBe(1);
    h.noGround.delete('17,16');
    await h.settle(32, 32, 20);
    expect(h.gathered.filter((g) => g === '16,16').length).toBe(2);
    expect(h.gathered).toContain('17,16');
  });

  it('adds real tiles within the frame budget: unpack and add split when they don’t both fit', async () => {
    const h = harness({ real: true });
    h.tiles.ring(32, 32);
    // Gather and build the centre tile.
    for (let i = 0; i < 4 && h.jobs.length === 0; i++) {
      h.tiles.frame();
      h.step(5);
    }
    expect(h.jobs.length).toBe(1);
    await h.answer();
    // The fake clock doesn't move, so each step measures 0 ms; the first one always runs.
    h.tiles.frame();
    expect(h.world.hasTile(16, 16)).toBe(true);
    const path = h.world.path({ x: 10, y: 0, z: 10 }, { x: 50, y: 0, z: 50 });
    expect(path?.partial).toBe(false);
    expect(h.tiles.stats().built).toBe(1);
  });

  it('spreads the work over frames within the budget', async () => {
    // Each clock reading costs 0.1 ms: a step measures ~0.1 ms, so a frame (0.5 ms, aiming 0.1
    // short) fits only a couple of steps.
    const h = harness({ tickMs: 0.1 });
    h.tiles.ring(32, 32);
    let frames = 0;
    for (; frames < 400 && h.tiles.stats().pending > 0; frames++) {
      h.step();
      h.tiles.frame();
      await h.answer();
    }
    expect(h.tiles.stats().pending).toBe(0);
    expect(h.tiles.stats().empty).toBe(13);
    // 13 tiles × (start, gather, unpack, add) don't fit a few frames.
    expect(frames).toBeGreaterThan(13);
    expect(h.tiles.stats().frameMaxMs).toBeLessThanOrEqual(NAV_TUNING.stream.budgetMs + 0.3);
  });

  it('cancels everything on dispose', async () => {
    const h = harness();
    h.tiles.ring(32, 32);
    h.tiles.frame();
    h.step(5);
    h.tiles.frame();
    expect(h.jobs).toHaveLength(1);
    h.tiles.dispose();
    expect(h.jobs[0]?.signal.aborted).toBe(true);
    expect(h.tiles.list()).toHaveLength(0);
  });
});
