/**
 * The worker side of the pool protocol (`worker-pool.ts`): runs a job handler on the messages a
 * pool sends and posts results back with their buffers transferred. Free of worker globals, so a
 * test can drive it in-process; a `*.worker.ts` file wires it to `self`.
 */

/** Pool → worker. `init` reaches every worker before any job (messages arrive in order). */
export type PoolRequest<Init, Job> =
  | { readonly kind: 'init'; readonly payload: Init }
  | { readonly kind: 'job'; readonly id: number; readonly payload: Job };

/** Worker → pool. */
export type PoolResponse<Result> =
  | { readonly kind: 'done'; readonly id: number; readonly result: Result }
  | { readonly kind: 'error'; readonly id: number; readonly message: string };

/** What a worker does: set up from the init payload, then turn each job into a result. */
export type JobHandler<Init, Job, Result> = {
  init(payload: Init): void;
  run(job: Job): { readonly result: Result; readonly transfer: readonly Transferable[] };
};

export type PostToPool<Result> = (
  message: PoolResponse<Result>,
  transfer: readonly Transferable[],
) => void;

/** Returns the worker's message handler. A failing job answers with an error, never throws. */
export function createWorkerHost<Init, Job, Result>(
  handler: JobHandler<Init, Job, Result>,
  post: PostToPool<Result>,
): (message: PoolRequest<Init, Job>) => void {
  let initError: string | null = null;
  return (message) => {
    if (message.kind === 'init') {
      try {
        handler.init(message.payload);
        initError = null;
      } catch (error) {
        initError = messageOf(error);
      }
      return;
    }
    if (initError !== null) {
      post({ kind: 'error', id: message.id, message: `init failed: ${initError}` }, []);
      return;
    }
    try {
      const { result, transfer } = handler.run(message.payload);
      post({ kind: 'done', id: message.id, result }, transfer);
    } catch (error) {
      post({ kind: 'error', id: message.id, message: messageOf(error) }, []);
    }
  };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
