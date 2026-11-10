/**
 * The navmesh worker (ADR-0007, ARCHITECTURE §15): builds one tile per job from the posted
 * collision shapes (`tile-jobs.ts`) and transfers it back packed. Only wiring lives here; the
 * logic runs in-process in tests.
 *
 * It lives in `engine/nav` rather than `src/workers` because the layer rules (ARCHITECTURE §4,
 * `scripts/check-layers.ts`) let workers import only `engine/procgen`, `engine/audio/dsp` and
 * `engine/streaming/worker-host` at runtime; P13.1's brief notes the alternative (allow
 * `engine/nav` for workers and move this file).
 */
import { createWorkerHost } from '../streaming/worker-host';
import { navTileJobs } from './tile-jobs';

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
