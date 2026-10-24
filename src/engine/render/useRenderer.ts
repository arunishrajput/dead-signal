import { useThree } from '@react-three/fiber';
import { Renderer } from 'three/webgpu';

/** R3F's `gl`, narrowed: R3F types it as WebGLRenderer, but ours is a three/webgpu Renderer. */
export function useRenderer(): Renderer {
  const gl: unknown = useThree((s) => s.gl);
  if (!(gl instanceof Renderer)) throw new Error('expected a three/webgpu Renderer as R3F gl');
  return gl;
}
