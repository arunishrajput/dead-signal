/**
 * Terrain chunk worker (ARCHITECTURE §10.2): builds the terrain from the posted spec, then one
 * chunk per job (`engine/procgen/terrain-chunk.ts`), transferring the buffers back. Only wiring
 * lives here; the logic runs in-process in tests.
 */
import { terrainChunkJobs } from '@engine/procgen/terrain-chunk';
import { createWorkerHost } from '@engine/streaming/worker-host';

type WorkerScope = {
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

// The app's DOM lib types `self` as a Window; in a dedicated worker it is the worker's scope.
const scope = self as unknown as WorkerScope;
const handle = createWorkerHost(terrainChunkJobs(), (message, transfer) =>
  scope.postMessage(message, [...transfer]),
);
// Only the pool posts here, with its typed protocol (`worker-host.ts`).
scope.onmessage = (event) => handle(event.data as Parameters<typeof handle>[0]);
