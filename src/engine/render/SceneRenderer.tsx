import { useScheduler } from '@engine/core/scheduler-react';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';

/** Registers the `render` phase system that draws R3F's scene with its default camera. */
export function SceneRenderer(): null {
  const scheduler = useScheduler();
  // R3F types `gl` as WebGLRenderer; at runtime it is our WebGPURenderer. Only `render()` is used.
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(
    () =>
      scheduler.register({
        id: 'render.scene',
        phase: 'render',
        enabled: true,
        update: () => gl.render(scene, camera),
      }),
    [scheduler, gl, scene, camera],
  );
  return null;
}
