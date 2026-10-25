import type { TerrainChunkData, TerrainChunkInit, TerrainChunkRequest } from '@engine/procgen';
import type { WorkerPool } from '@engine/streaming/worker-pool';
import { createWorkerPool, defaultPoolSize, fromWorker } from '@engine/streaming/worker-pool';

export type TerrainWorkers = WorkerPool<TerrainChunkInit, TerrainChunkRequest, TerrainChunkData>;

/**
 * The chunk workers (`workers/chunkgen.worker.ts`), initialized with the terrain spec and grid so
 * they build the same terrain as the main thread. One per spare core, 1 to 4.
 */
export function createTerrainWorkers(
  init: TerrainChunkInit,
  size: number = defaultPoolSize(navigator.hardwareConcurrency),
): TerrainWorkers {
  const pool: TerrainWorkers = createWorkerPool({
    create: () =>
      fromWorker(
        // Vite bundles the worker from this literal URL (ES module worker, vite.config `worker`).
        new Worker(new URL('../../workers/chunkgen.worker.ts', import.meta.url), {
          type: 'module',
          name: 'chunkgen',
        }),
      ),
    size,
  });
  pool.init(init);
  return pool;
}
