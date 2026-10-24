import { Fn, fract, luminance, rand, screenUV, time, uniform, vec4 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

export type GrainParams = {
  /** Peak amplitude of the noise in display units (0.05 = ±2.5% of full white). */
  readonly intensity: number;
};

export type GrainEffect = PostEffect & { setIntensity(value: number): void };

/**
 * Film grain (ldr stage): zero-mean per-pixel noise re-seeded every frame. It peaks in the
 * midtones, as real grain reads, and fades towards black and white so shadows stay inky.
 */
export function createGrainEffect(params: GrainParams): GrainEffect {
  const intensity = uniform(params.intensity);
  const grain = Fn(([color]: [Node<'vec4'>]) => {
    // fract(time) shifts the hash input every frame; screenUV keeps it per-pixel.
    const noise = rand(screenUV.add(fract(time))).sub(0.5);
    const luma = luminance(color.rgb).clamp(0, 1);
    // 0.25 + 3·l(1−l): 0.25 at black and white, 1.0 at mid-grey (l = 0.5).
    const response = luma.mul(luma.oneMinus()).mul(3).add(0.25);
    return vec4(color.rgb.add(noise.mul(intensity).mul(response)), color.a);
  });
  return {
    id: 'grain',
    stage: 'ldr',
    order: 900,
    tiers: QUALITY_TIERS,
    enabled: true,
    build: (input) => grain(input),
    setIntensity: (value) => {
      intensity.value = value;
    },
  };
}
