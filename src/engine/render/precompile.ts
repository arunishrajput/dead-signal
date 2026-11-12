import type { Object3D } from 'three/webgpu';
import { Group, Mesh } from 'three/webgpu';

/**
 * Shader pipelines for materials that nothing in view uses yet (a road kind across the valley, a
 * tree species elsewhere): left alone they compile on first sight, a hitch in the middle of play.
 * The caller gives one mesh per material with a zero-area triangle (no pixels) in a geometry with
 * the real meshes' attribute layout (three keys shader builds by material and layout, so these
 * warm the real meshes; except `InstancedMesh`, keyed per object, which can't be warmed by a
 * stand-in: instance in the shader instead). The group never culls them, so the loading screen's
 * asynchronous warm-up compile (`Warmup`; the scene isn't drawn before it) builds their
 * pipelines; once the group has been drawn `frames` times it leaves its parent, and `onDone`
 * runs after that frame (dispose the geometries there).
 */
export function createPrecompileGroup(
  meshes: readonly Mesh[],
  options: { readonly frames?: number; readonly onDone?: () => void } = {},
): Group {
  const group = new Group();
  group.name = 'precompile';
  const frames = options.frames ?? 10;
  let drawn = 0;
  for (const mesh of meshes) {
    // Shadow flags stay as the caller set them: they change the pipelines too.
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  const first = meshes[0];
  if (first) {
    first.onAfterRender = () => {
      drawn += 1;
      if (drawn < frames || !group.parent) return;
      group.removeFromParent();
      // This frame's commands still reference the meshes' buffers until it is submitted: let it
      // finish before anything is disposed.
      const done = options.onDone;
      if (done) setTimeout(done, 0);
    };
  }
  return group;
}

/**
 * Warms a few real meshes in place instead (a handful of static draws, `InstancedMesh` included):
 * frustum culling stays off on every mesh under `root` until one of them has been drawn `frames`
 * times, so the warm-up compile and the first frames build them all wherever they stand; then
 * each mesh gets its own setting back and `onDone` is called. Returns a cancel that restores them
 * early (unmount).
 */
export function warmInPlace(root: Object3D, frames = 10, onDone?: () => void): () => void {
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (o instanceof Mesh) meshes.push(o);
  });
  const culled = meshes.map((m) => m.frustumCulled);
  for (const m of meshes) m.frustumCulled = false;
  const sentinel = meshes[0];
  if (!sentinel) return () => {};
  const previous = sentinel.onAfterRender;
  let drawn = 0;
  let done = false;
  const restore = (): void => {
    if (done) return;
    done = true;
    meshes.forEach((m, i) => {
      m.frustumCulled = culled[i] ?? true;
    });
    sentinel.onAfterRender = previous;
  };
  sentinel.onAfterRender = (...args) => {
    previous.apply(sentinel, args);
    drawn += 1;
    if (drawn < frames) return;
    restore();
    onDone?.();
  };
  return restore;
}
