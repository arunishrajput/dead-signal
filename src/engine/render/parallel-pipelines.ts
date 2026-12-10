/**
 * Parallel pipeline compiles for the loading screen's warm-up (P18.3). Both reach into three's
 * pipeline cache (`renderer._pipelines`, internal in r186): `getForRender(renderObject, promises)`
 * creates a render object's pipeline, and with a promise list it compiles without blocking
 * (WebGL: `KHR_parallel_shader_compile`, polled once an animation frame; WebGPU:
 * `createRenderPipelineAsync`), pushing a promise that settles when it's ready.
 */

type PromiseSink = { push(p: Promise<unknown>): number };
/** three's pipeline cache (internal): what `Renderer._renderObjectDirect` asks for each draw. */
type Pipelines = {
  getForRender(renderObject: unknown, promises?: PromiseSink | null): unknown;
  updateForRender(renderObject: unknown): void;
};

function pipelinesOf(renderer: unknown): Pipelines | null {
  const pipelines = (renderer as { _pipelines?: Pipelines })._pipelines;
  return pipelines && typeof pipelines.getForRender === 'function' ? pipelines : null;
}

/** Puts back (or removes) an own property that shadowed the prototype's method. */
function restoreMethod<K extends keyof Pipelines>(
  pipelines: Pipelines,
  key: K,
  own: boolean,
  before: Pipelines[K],
): void {
  if (own) pipelines[key] = before;
  else delete (pipelines as Partial<Pipelines>)[key];
}

/**
 * Runs `compile` (three's `compileAsync`, directly or through a pass) with every pipeline it asks
 * for compiling at once, then waits for them all. `compileAsync` walks the scene one object at a
 * time and awaits each object's pipeline before the next: a cold WebGL program costs at least one
 * animation frame's poll plus its link, in turn (P18.3: ~26 s cold, ~12 s warm on WebGL High).
 * Here the promises go to one list instead, so the walk only builds nodes (and still yields between
 * objects) while the GPU process links everything it has been handed side by side.
 */
export async function compileInParallel(
  renderer: unknown,
  compile: () => Promise<void>,
): Promise<void> {
  const pipelines = pipelinesOf(renderer);
  if (!pipelines) return compile();
  const promises: Promise<unknown>[] = [];
  const own = Object.hasOwn(pipelines, 'getForRender');
  const before = pipelines.getForRender;
  pipelines.getForRender = (renderObject, list) =>
    before.call(pipelines, renderObject, list ? promises : list);
  try {
    await compile();
  } finally {
    restoreMethod(pipelines, 'getForRender', own, before);
  }
  await Promise.all(promises);
}

/**
 * Pipelines first met while drawing compile in parallel too. three creates a pipeline it meets
 * mid-draw synchronously: WebGL then blocks on each program's link in turn (a cold shader cache
 * compiled 196 programs, the shadow passes' depth variants and the post quads that `compileAsync`
 * doesn't reach, in one 42.7 s frame, P17), WebGPU on `createRenderPipeline`. Handed a promise list
 * instead it links them all at once and skips each draw until its pipeline is ready. Returns how
 * many are still compiling, and the undo.
 */
export function parallelPipelines(renderer: unknown): { pending(): number; restore(): void } {
  const pipelines = pipelinesOf(renderer);
  if (!pipelines) return { pending: () => 0, restore: () => {} };
  let pending = 0;
  const settle = (): void => {
    pending--;
  };
  const sink: PromiseSink = {
    push: (p) => {
      pending++;
      p.then(settle, settle);
      return pending;
    },
  };
  const own = Object.hasOwn(pipelines, 'updateForRender');
  const before = pipelines.updateForRender;
  pipelines.updateForRender = (renderObject) => {
    pipelines.getForRender(renderObject, sink);
  };
  return {
    pending: () => pending,
    restore: () => restoreMethod(pipelines, 'updateForRender', own, before),
  };
}
