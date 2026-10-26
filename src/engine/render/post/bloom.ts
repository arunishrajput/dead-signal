import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { clamp, Fn, float, luminance, max, screenSize, uniform, uv, vec2, vec4 } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { QUALITY_PRESETS, QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

export type BloomParams = {
  /** How much of the glow is added back. */
  readonly strength: number;
  /** 0 tight … 1 wide: weights the wider mips of the blur. */
  readonly radius: number;
  /**
   * Luminance, as displayed (after exposure), where the glow starts; the soft knee eases in
   * `knee` below it so a light coming up doesn't pop.
   */
  readonly threshold: number;
  readonly knee: number;
  /** The bright pass and its blur chain run at this share of the screen's resolution. */
  readonly resolution: number;
};

export type BloomEffect = PostEffect & {
  readonly params: {
    readonly strength: UniformNode<'float', number>;
    readonly radius: UniformNode<'float', number>;
    readonly threshold: UniformNode<'float', number>;
    readonly knee: UniformNode<'float', number>;
  };
};

/** Tiers with bloom in their preset (PRD §6.1: Medium and up). */
const BLOOM_TIERS = QUALITY_TIERS.filter((t) => QUALITY_PRESETS[t].post.bloom);

/**
 * The share of a colour of luminance `l` that passes a soft-knee threshold (Karis 2013): nothing
 * below `threshold − knee`, a quadratic ease through the knee, then everything above the threshold
 * less the threshold itself. CPU twin of the bright pass in {@link createBloomEffect}.
 */
export function softKneeShare(l: number, threshold: number, knee: number): number {
  const soft = Math.min(Math.max(l - threshold + knee, 0), 2 * knee);
  const eased = (soft * soft) / (4 * knee + 1e-5);
  return Math.max(eased, l - threshold) / Math.max(l, 1e-5);
}

/**
 * Bloom (hdr stage, P8.1): three's `BloomNode` (a bright pass, then five mips of separable blur)
 * on the scene pass's own colour, so only what the scene emits or reflects glows (sodium lamps'
 * glass, fireflies, a lightning flash on the wet road), never the volumetric shafts, and the rest
 * of the hdr chain isn't evaluated twice. The bright pass judges luminance at the displayed
 * exposure, so the same lamp glows alike at dusk and midnight; its four taps a texel keep a
 * one-pixel firefly from flickering in the half-resolution target.
 */
export function createBloomEffect(params: BloomParams): BloomEffect {
  const strength = uniform(params.strength);
  const radius = uniform(params.radius);
  const threshold = uniform(params.threshold);
  const knee = uniform(params.knee);
  const built: { dispose(): void }[] = [];

  return {
    id: 'bloom',
    stage: 'hdr',
    order: 30,
    tiers: BLOOM_TIERS,
    enabled: true,
    params: { strength, radius, threshold, knee },
    build(input, ctx) {
      if (!ctx.scene) return input;
      const exposure = ctx.exposure ?? float(1);
      const source = ctx.scene.getTextureNode('output');
      const glow = bloom(source, strength, radius, threshold);
      glow.setResolutionScale(params.resolution);
      // Inside the bright pass `screenSize` is its target's: half a texel there reaches the four
      // scene pixels under it.
      const brightPass = (): Node<'vec4'> => {
        const o = vec2(0.25).div(screenSize);
        const c = source
          .sample(uv().add(vec2(o.x, o.y)))
          .add(source.sample(uv().add(vec2(o.x.negate(), o.y))))
          .add(source.sample(uv().add(vec2(o.x, o.y.negate()))))
          .add(source.sample(uv().sub(o)))
          .mul(0.25);
        const l = luminance(c.rgb).mul(exposure);
        const soft = clamp(l.sub(threshold).add(knee), 0, knee.mul(2));
        const eased = soft.mul(soft).div(knee.mul(4).add(1e-5));
        const share = max(eased, l.sub(threshold)).div(max(l, 1e-5));
        return vec4(c.rgb.mul(share), 1);
      };
      // Typed as returning nothing; three uses what it returns as the bright pass's fragment.
      glow.highPassFn = brightPass as unknown as typeof glow.highPassFn;
      built.push(glow);
      const add = Fn(([color]: [Node<'vec4'>]) => vec4(color.rgb.add(glow.rgb), color.a));
      return add(input);
    },
    dispose() {
      for (const d of built) d.dispose();
      built.length = 0;
    },
  };
}
