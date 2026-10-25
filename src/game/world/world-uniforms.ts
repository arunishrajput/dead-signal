import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';

/** Uniforms every open-world material shares; P7's weather drives them. */
export type WorldUniforms = {
  /** 0 dry … 1 soaked (terrain, roads, later props). */
  readonly wetness: UniformNode<'float', number>;
};

export function createWorldUniforms(): WorldUniforms {
  return { wetness: uniform(0) };
}
