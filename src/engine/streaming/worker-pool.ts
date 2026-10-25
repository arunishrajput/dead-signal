/**
 * A pool of workers running one kind of job (ARCHITECTURE §10.2): typed messages
 * (`worker-host.ts`), transferable results, FIFO dispatch to idle workers (one job each, so a
 * cancelled job never waits behind work it doesn't need) and cancellation by `AbortSignal`.
 * A cancelled job leaves the queue at once; if a worker already has it, its result is dropped.
 */
import type { PoolRequest, PoolResponse } from './worker-host';

/** The transport to one worker; `fromWorker` adapts a real `Worker`, tests use an in-process one. */
export type WorkerLike = {
  post(message: unknown, transfer: readonly Transferable[]): void;
  /** Sets the handlers for messages from the worker and for failures (a script error). */
  listen(onMessage: (data: unknown) => void, onError: (message: string) => void): void;
  terminate(): void;
};

export function fromWorker(worker: Worker): WorkerLike {
  return {
    post: (message, transfer) => worker.postMessage(message, [...transfer]),
    listen: (onMessage, onError) => {
      worker.onmessage = (event) => onMessage(event.data);
      worker.onerror = (event) => {
        event.preventDefault();
        onError(event.message || 'worker error');
      };
      worker.onmessageerror = () => onError('a worker message could not be deserialized');
    },
    terminate: () => worker.terminate(),
  };
}

/** Workers for this machine: one per spare core, 1 to 4 (ARCHITECTURE §10.2). */
export function defaultPoolSize(hardwareConcurrency: number | undefined): number {
  return Math.min(4, Math.max(1, (hardwareConcurrency ?? 2) - 1));
}

export type RunOptions = {
  readonly signal?: AbortSignal;
  /** Buffers in the job to transfer to the worker instead of copying. */
  readonly transfer?: readonly Transferable[];
};

export type WorkerPoolStats = {
  readonly size: number;
  readonly queued: number;
  readonly running: number;
  readonly completed: number;
  readonly cancelled: number;
  readonly failed: number;
};

export type WorkerPool<Init, Job, Result> = {
  readonly size: number;
  /** Sends the setup every worker needs; workers handle it before any later job. */
  init(payload: Init, transfer?: readonly Transferable[]): void;
  run(job: Job, options?: RunOptions): Promise<Result>;
  /** Jobs queued or running. */
  readonly busy: number;
  stats(): WorkerPoolStats;
  /** Terminates the workers; pending jobs reject with an `AbortError`. */
  dispose(): void;
};

type Entry<Job, Result> = {
  readonly id: number;
  readonly job: Job;
  readonly transfer: readonly Transferable[];
  readonly resolve: (result: Result) => void;
  readonly reject: (error: unknown) => void;
  readonly signal: AbortSignal | undefined;
  readonly onAbort: () => void;
  settled: boolean;
};

type Slot<Job, Result> = { readonly worker: WorkerLike; running: Entry<Job, Result> | null };

export function abortError(): DOMException {
  return new DOMException('The job was cancelled', 'AbortError');
}

export function createWorkerPool<Init, Job, Result>(options: {
  readonly create: () => WorkerLike;
  readonly size: number;
}): WorkerPool<Init, Job, Result> {
  const size = Math.max(1, Math.floor(options.size));
  const queue: Entry<Job, Result>[] = [];
  const slots: Slot<Job, Result>[] = [];
  let nextId = 1;
  let disposed = false;
  let completed = 0;
  let cancelled = 0;
  let failed = 0;
  const runningCount = (): number => {
    let n = 0;
    for (const slot of slots) if (slot.running) n++;
    return n;
  };

  const settle = (entry: Entry<Job, Result>): boolean => {
    if (entry.settled) return false;
    entry.settled = true;
    entry.signal?.removeEventListener('abort', entry.onAbort);
    return true;
  };

  const pump = (): void => {
    for (const slot of slots) {
      if (slot.running || queue.length === 0) continue;
      const entry = queue.shift();
      if (!entry) break;
      slot.running = entry;
      const request: PoolRequest<Init, Job> = { kind: 'job', id: entry.id, payload: entry.job };
      slot.worker.post(request, entry.transfer);
    }
  };

  for (let i = 0; i < size; i++) {
    const slot: Slot<Job, Result> = { worker: options.create(), running: null };
    slot.worker.listen(
      (data) => {
        const message = data as PoolResponse<Result>; // our own protocol (worker-host.ts)
        const entry = slot.running;
        if (!entry || entry.id !== message.id) return;
        slot.running = null;
        if (settle(entry)) {
          if (message.kind === 'done') {
            completed++;
            entry.resolve(message.result);
          } else {
            failed++;
            entry.reject(new Error(`[worker-pool] ${message.message}`));
          }
        }
        pump();
      },
      (message) => {
        // A crashed worker loses its job; the pool keeps going with the others.
        const entry = slot.running;
        slot.running = null;
        if (entry && settle(entry)) {
          failed++;
          entry.reject(new Error(`[worker-pool] ${message}`));
        }
        pump();
      },
    );
    slots.push(slot);
  }

  return {
    size,
    init: (payload, transfer = []) => {
      const request: PoolRequest<Init, Job> = { kind: 'init', payload };
      for (const slot of slots) slot.worker.post(request, transfer);
    },
    run: (job, runOptions = {}) =>
      new Promise<Result>((resolve, reject) => {
        const { signal } = runOptions;
        if (disposed || signal?.aborted) {
          reject(abortError());
          return;
        }
        const entry: Entry<Job, Result> = {
          id: nextId++,
          job,
          transfer: runOptions.transfer ?? [],
          resolve,
          reject,
          signal,
          settled: false,
          onAbort: () => {
            if (!settle(entry)) return;
            cancelled++;
            const at = queue.indexOf(entry);
            if (at >= 0) queue.splice(at, 1);
            // A running job keeps its worker until the worker answers; the answer is dropped.
            reject(abortError());
          },
        };
        signal?.addEventListener('abort', entry.onAbort, { once: true });
        queue.push(entry);
        pump();
      }),
    get busy() {
      return queue.length + runningCount();
    },
    stats: () => ({
      size,
      queued: queue.length,
      running: runningCount(),
      completed,
      cancelled,
      failed,
    }),
    dispose: () => {
      if (disposed) return;
      disposed = true;
      for (const entry of [...queue, ...slots.map((s) => s.running)]) {
        if (entry && settle(entry)) entry.reject(abortError());
      }
      queue.length = 0;
      for (const slot of slots) {
        slot.running = null;
        slot.worker.terminate();
      }
    },
  };
}
