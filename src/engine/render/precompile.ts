import type { Mesh } from 'three/webgpu';
import { Group } from 'three/webgpu';

/**
 * Shader pipelines for materials that nothing in view uses yet (a road kind across the valley, a
 * tree species elsewhere): left alone they compile on first sight, a hitch in the middle of play.
 * The caller gives one mesh per material with a zero-area triangle (no pixels) in a geometry that
 * carries the attributes the material reads (an `InstancedMesh` for instanced materials). The
 * group never culls them, so the loading screen's warm-up compile and first frames build their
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
