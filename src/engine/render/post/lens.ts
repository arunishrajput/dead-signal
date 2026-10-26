import { Fn, rtt, screenSize, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

export type LensParams = {
  /**
   * Barrel distortion: k in r' = r(1 + k r²), r in screen heights from the centre. Small: a lens,
   * not a fisheye. The picture is scaled so the corners still land on the screen.
   */
  readonly distortion: number;
  /** Chromatic aberration at the corners, in pixels (red out, blue in; none at the centre). */
  readonly chromaticPx: number;
};

export type LensEffect = PostEffect & {
  readonly params: {
    readonly distortion: UniformNode<'float', number>;
    /** Pixels of red/blue split at the corners; P8.2's fear pulse adds to it. */
    readonly chromaticPx: UniformNode<'float', number>;
  };
};

/**
 * Lens (ldr stage, P8.1b, every tier): a slight barrel distortion and, where the tier has it
 * (`QualitySettings.post.chromaticAberration`, High and up), a radial chromatic aberration, in one
 * pass. Both resample the picture, so it is drawn to a target first (one full-screen pass) and read
 * back at the distorted coordinate: once, or once a channel with red pushed out and blue in. Every
 * tier pays the pass because P8.2's radio static and fear distortion resample here too. The
 * corners of a 16:9 screen are √(0.89² + 0.5²) ≈ 1.02 screen heights out; the scale keeps them on
 * the picture.
 */
export function createLensEffect(params: LensParams): LensEffect {
  const distortion = uniform(params.distortion);
  const chromaticPx = uniform(params.chromaticPx);
  const built: { dispose(): void }[] = [];

  return {
    id: 'lens',
    stage: 'ldr',
    order: 300,
    tiers: QUALITY_TIERS,
    enabled: true,
    params: { distortion, chromaticPx },
    build(input, ctx) {
      const chromatic = ctx.quality.post.chromaticAberration;
      const picture = rtt(input);
      if (picture.renderTarget) built.push(picture.renderTarget);
      const lens = Fn(() => {
        const aspect = screenSize.x.div(screenSize.y);
        // Centred, in screen heights.
        const p = uv().sub(0.5).mul(vec2(aspect, 1));
        const r2 = p.dot(p);
        // The corner (r² = aspect²/4 + 1/4) maps back onto itself.
        const corner = aspect.mul(aspect).add(1).mul(0.25);
        const scale = distortion.mul(corner).add(1);
        const warped = p.mul(distortion.mul(r2).add(1)).div(scale);
        // Chromatic split grows with r² to `chromaticPx` at the corner.
        const split = chromaticPx.div(screenSize.y).mul(r2.div(corner));
        const dir = warped.div(warped.length().max(1e-4));
        const toUv = (q: Node<'vec2'>) => q.div(vec2(aspect, 1)).add(0.5);
        const center = picture.sample(toUv(warped));
        if (!chromatic) return center;
        const red = picture.sample(toUv(warped.add(dir.mul(split)))).r;
        const blue = picture.sample(toUv(warped.sub(dir.mul(split)))).b;
        return vec4(red, center.g, blue, center.a);
      });
      return lens();
    },
    dispose() {
      for (const d of built) d.dispose();
      built.length = 0;
    },
  };
}
