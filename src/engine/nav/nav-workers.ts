import type { WorkerLike, WorkerPool } from '../streaming/worker-pool';
import { createWorkerPool, fromWorker } from '../streaming/worker-pool';
import type { NavJobInit, NavTileJob, NavTileResult } from './tile-jobs';

export type NavWorkers = WorkerPool<NavJobInit, NavTileJob, NavTileResult>;

/**
 * The navmesh worker pool (`navmesh.worker.ts`), set up with the build settings. One worker is
 * plenty (a tile takes ~60 ms; the ring of tiles round the player is a dozen), and leaves the
 * other cores to the terrain's chunk workers. `create` swaps the transport (tests).
 */
export function createNavWorkers(
  init: NavJobInit,
  size = 1,
  create: () => WorkerLike = () =>
    fromWorker(
      // Vite bundles the worker from this literal URL (ES module worker, vite.config `worker`).
      new Worker(new URL('../../workers/navmesh.worker.ts', import.meta.url), {
        type: 'module',
        name: 'navmesh',
      }),
    ),
): NavWorkers {
  const pool: NavWorkers = createWorkerPool({ create, size });
  pool.init(init);
  return pool;
}
