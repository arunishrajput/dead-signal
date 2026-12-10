/** three's render contexts (internal, r186): one per attachment layout, MRT and call depth. */
type RenderContexts = {
  get(renderTarget?: unknown, mrt?: unknown, callDepth?: number): unknown;
};
/** A depth no real render nests to: the scene pass's own (see {@link pinSceneContext}). */
export const SCENE_PASS_DEPTH = 1000;
/** Per renderer's render contexts: the targets pinned to {@link SCENE_PASS_DEPTH}. */
const pinnedTargets = new WeakMap<RenderContexts, Set<() => unknown>>();

/**
 * Gives the scene pass one render context, compiled or drawn (P18.3). three keys a render context
 * by call depth (a nested render mustn't reuse its caller's) and every material build by its
 * render context; `compileAsync` always looks up depth 0, but the scene pass draws nested inside
 * the post graph's quads (depth 2 at High), so every material the warm-up had compiled was built
 * again, synchronously, in the first frame (~90 builds, 1.3 s on WebGL). Lookups for the pass's
 * own target get a depth nothing else renders at; clears (depth −1) keep theirs. Returns the undo.
 */
export function pinSceneContext(renderer: unknown, target: () => unknown): () => void {
  const contexts = (renderer as { _renderContexts?: RenderContexts })._renderContexts;
  if (!contexts || typeof contexts.get !== 'function') return () => {};
  let targets = pinnedTargets.get(contexts);
  if (!targets) {
    const pinned = new Set<() => unknown>();
    targets = pinned;
    pinnedTargets.set(contexts, pinned);
    const lookup = contexts.get.bind(contexts);
    contexts.get = (renderTarget = null, mrt = null, callDepth = 0) => {
      if (renderTarget !== null && callDepth !== -1) {
        for (const pinnedTarget of pinned) {
          if (pinnedTarget() === renderTarget) return lookup(renderTarget, mrt, SCENE_PASS_DEPTH);
        }
      }
      return lookup(renderTarget, mrt, callDepth);
    };
  }
  targets.add(target);
  const own = targets;
  return () => {
    own.delete(target);
  };
}
