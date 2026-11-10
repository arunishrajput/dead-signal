import { buildTile } from 'navcat';
import { describe, expect, it } from 'vitest';
import type { PoolRequest } from '../streaming/worker-host';
import { createWorkerHost } from '../streaming/worker-host';
import type { WorkerLike } from '../streaming/worker-pool';
import { createNavWorkers } from './nav-workers';
import { createNavWorld } from './nav-world';
import { createShapeSetBuilder, shapeBuffers } from './shapes';
import { TEST_CONFIG } from './test-geometry';
import { generateNavTile } from './tile-gen';
import type { NavJobInit, NavTileJob, NavTileResult } from './tile-jobs';
import { navTileJobs } from './tile-jobs';
import { packTile, unpackTile } from './tile-pack';
import { solidsOf, triangulateShapes } from './triangulate';

const INIT: NavJobInit = { config: TEST_CONFIG, prismSides: 8 };

/** A flat heightfield chunk (tile 16, 16 and its border) with a box and a few trunks. */
function shapes(): ReturnType<ReturnType<typeof createShapeSetBuilder>['take']> {
  const b = createShapeSetBuilder();
  const n = 68;
  // 68 one-metre cells centred on the tile: x and z from −2 to 66.
  b.heightfield({
    x: 32,
    y: 0,
    z: 32,
    nrows: n,
    ncols: n,
    scaleX: n,
    scaleY: 1,
    scaleZ: n,
    heights: new Float32Array((n + 1) * (n + 1)),
  });
  b.box(20, 1, 30, 2, 1, 3, 0, 0, 0, 1);
  for (let k = 0; k < 5; k++) b.round('capsule', 40 + k * 4, 2, 10, 1.5, 0.3, 0, 0, 0, 1);
  return b.take();
}

/** The pool's worker in this thread (messages as later tasks, like postMessage). */
function inProcess(log: { transferred: number }): WorkerLike {
  let onMessage: (data: unknown) => void = () => {};
  const host = createWorkerHost(navTileJobs(), (message, transfer) => {
    log.transferred += transfer.length;
    setTimeout(() => onMessage(message), 0);
  });
  return {
    post: (message) => setTimeout(() => host(message as PoolRequest<NavJobInit, NavTileJob>), 0),
    listen: (handle) => {
      onMessage = handle;
    },
    terminate: () => {},
  };
}

describe('packTile / unpackTile', () => {
  it('round-trips a built tile exactly', () => {
    const set = shapes();
    const params = generateNavTile(
      { triangles: triangulateShapes(set, null, 8), solids: solidsOf(set) },
      16,
      16,
      TEST_CONFIG,
    );
    expect(params).not.toBeNull();
    if (!params) return;
    const built = buildTile(params);
    expect(unpackTile(packTile(built))).toEqual(built);
  });
});

describe('navTileJobs', () => {
  it('builds a packed tile from shapes and hands back its buffers to transfer', () => {
    const jobs = navTileJobs();
    jobs.init(INIT);
    const { result, transfer } = jobs.run({ tx: 16, tz: 16, seq: 3, shapes: shapes() });
    expect(result.seq).toBe(3);
    expect(result.tile).not.toBeNull();
    expect(result.polys).toBeGreaterThan(0);
    expect(result.triangles).toBeGreaterThan(68 * 68 * 2 - 1);
    expect(transfer.length).toBe(7);
    // It goes in the world as is and keeps the agent off the box and the trunks.
    const world = createNavWorld({
      originX: TEST_CONFIG.originX,
      originZ: TEST_CONFIG.originZ,
      tileSizeM: 64,
      searchM: 2,
      searchHeightM: 3,
      maxPathPoints: 64,
    });
    if (result.tile) world.setTile(16, 16, unpackTile(result.tile));
    const out = { x: 0, y: 0, z: 0 };
    // On the box: only its (walkable) top, 2 m up; nothing at the ground inside it.
    if (world.closest({ x: 20, y: 0, z: 30 }, out, 0.05)) expect(out.y).toBeGreaterThan(1.9);
    expect(world.closest({ x: 44, y: 0, z: 10 }, out, 0.05)).toBe(false);
    expect(world.closest({ x: 46, y: 0, z: 10 }, out, 0.05)).toBe(true);
    const path = world.path({ x: 10, y: 0, z: 30 }, { x: 30, y: 0, z: 30 });
    expect(path?.partial).toBe(false);
  });

  it('answers null for a tile with nothing walkable, and refuses jobs before init', () => {
    const jobs = navTileJobs();
    expect(() => jobs.run({ tx: 0, tz: 0, seq: 1, shapes: shapes() })).toThrow(/before init/);
    jobs.init(INIT);
    const { result, transfer } = jobs.run({ tx: 0, tz: 0, seq: 1, shapes: shapes() });
    expect(result.tile).toBeNull();
    expect(transfer).toHaveLength(0);
  });

  it('runs through the pool: shapes transferred in, the tile transferred out', async () => {
    const log = { transferred: 0 };
    const pool = createNavWorkers(INIT, 1, () => inProcess(log));
    const set = shapes();
    const result: NavTileResult = await pool.run(
      { tx: 16, tz: 16, seq: 1, shapes: set },
      { transfer: shapeBuffers(set) },
    );
    expect(result.tile).not.toBeNull();
    expect(log.transferred).toBe(7);
    // A superseded request: aborted, its answer never arrives.
    const controller = new AbortController();
    const stale = pool.run(
      { tx: 16, tz: 16, seq: 2, shapes: shapes() },
      { signal: controller.signal },
    );
    controller.abort();
    await expect(stale).rejects.toThrow(/cancelled/);
    pool.dispose();
  });
});
