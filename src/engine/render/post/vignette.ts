import { Fn, screenSize, screenUV, smoothstep, uniform, vec2, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

export type VignetteParams = {
  /** Darkening at the rim, 0 (none) to 1 (black). */
  readonly strength: number;
  /** Distances from the centre, in screen heights (aspect-corrected, so the falloff is round). */
  readonly innerRadius: number;
  readonly outerRadius: number;
};

/** Vignette (ldr stage): a round falloff from `innerRadius` (untouched) to `outerRadius` (full). */
export function createVignetteEffect(params: VignetteParams): PostEffect {
  const strength = uniform(params.strength);
  const inner = uniform(params.innerRadius);
  const outer = uniform(params.outerRadius);
  const vignette = Fn(([color]: [Node<'vec4'>]) => {
    const aspect = screenSize.x.div(screenSize.y);
    const distance = screenUV.sub(0.5).mul(vec2(aspect, 1)).length();
    const falloff = smoothstep(inner, outer, distance);
    return vec4(color.rgb.mul(falloff.mul(strength).oneMinus()), color.a);
  });
  return {
    id: 'vignette',
    stage: 'ldr',
    order: 950,
    tiers: QUALITY_TIERS,
    enabled: true,
    build: (input) => vignette(input),
  };
}
