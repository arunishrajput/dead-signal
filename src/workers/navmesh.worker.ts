/**
 * The navmesh worker (ADR-0007, ARCHITECTURE §15): builds one tile per job from the posted
 * collision shapes (`engine/nav/tile-jobs.ts`) and transfers it back packed. Only wiring lives
 * here; the logic runs in-process in tests. The pool is `engine/nav/nav-workers.ts`.
 */
import { navTileJobs } from '@engine/nav/tile-jobs';
import { createWorkerHost } from '@engine/streaming/worker-host';

type WorkerScope = {
  onmessage: ((event: { readonly data: unknown }) => void) | null;
  postMessage(message: unknown, transfer: Transferable[]): void;
};

// The app's DOM lib types `self` as a Window; in a dedicated worker it is the worker's scope.
const scope = self as unknown as WorkerScope;
const handle = createWorkerHost(navTileJobs(), (message, transfer) =>
  scope.postMessage(message, [...transfer]),
);
// Only the pool posts here, with its typed protocol (`worker-host.ts`).
scope.onmessage = (event) => handle(event.data as Parameters<typeof handle>[0]);
