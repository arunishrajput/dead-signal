import { WIND_TUNING } from '@content/tuning/wind';
import type { Wind } from '@engine/render/wind';
import { createWind } from '@engine/render/wind';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';

/** Uniforms every open-world material shares; P7's weather drives them. */
export type WorldUniforms = {
  /** 0 dry … 1 soaked (terrain, roads, later props). */
  readonly wetness: UniformNode<'float', number>;
  /** The global wind (vegetation sway; later rain and audio), ticked by `WorldWind`. */
  readonly wind: Wind;
};

export function createWorldUniforms(): WorldUniforms {
  return { wetness: uniform(0), wind: createWind(WIND_TUNING) };
}
