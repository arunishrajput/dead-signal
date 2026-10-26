import SSAONode from 'three/addons/tsl/display/SSAONode.js';
import {
  exp,
  Fn,
  float,
  getNormalFromDepth,
  min,
  mix,
  perspectiveDepthToViewZ,
  reference,
  smoothstep,
  uniform,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { QUALITY_PRESETS, QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

export type AoParams = {
  /** How far round a pixel occluders count, m (and the blur's depth scale). */
  readonly radiusM: number;
  /** Scales the obscurance before it's inverted: higher, darker creases. */
  readonly intensity: number;
  /** Occluders this close to the tangent plane (a cosine) don't count: stops self-shadowing. */
  readonly bias: number;
  /** How much of the occlusion darkens the colour: 0 none … 1 all of it. */
  readonly strength: number;
  /** The AO fades with view distance: whole until `fadeStartM`, gone at `fadeEndM`. */
  readonly fadeStartM: number;
  readonly fadeEndM: number;
  /** The denoising blur's edge stop: higher keeps silhouettes sharper. */
  readonly blurSharpness: number;
};

export type AoEffect = PostEffect & {
  readonly params: {
    readonly strength: UniformNode<'float', number>;
    readonly intensity: UniformNode<'float', number>;
    readonly radius: UniformNode<'float', number>;
    readonly bias: UniformNode<'float', number>;
    /** Debug: 1 shows the occlusion itself (white open, black occluded) instead of the scene. */
    readonly show: UniformNode<'float', number>;
  };
};

/** Tiers with AO in their preset (PRD §6.1: High and Ultra). */
const AO_TIERS = QUALITY_TIERS.filter((t) => QUALITY_PRESETS[t].post.ao !== null);

/**
 * Screen-space ambient occlusion (hdr stage, P8.1): three's `SSAONode` (a rotated Vogel disk of
 * single depth taps a pixel, then its own depth-aware separable blur) on the scene pass's depth, at
 * the tier's resolution and samples, multiplied into the colour. Normals are rebuilt from the depth
 * inline: an MRT normal would hold the last transparent sprite's (rain streaks included). One scene
 * pass means the AO darkens all the light, not only the ambient: feeding it into the materials
 * needs a depth prepass, the scene drawn twice. It fades out with distance and behind the haze.
 * Not GTAO (the PRD's first pick, ADR-0017): r186's `GTAONode` gave weak contact shading and
 * speckled grazing ground at our scale. Debug: `__DS__.post.toggle('ao', on)`,
 * `__DS__.postParams`, the AO panel folder (`show` draws the occlusion alone).
 */
export function createAoEffect(
  params: AoParams,
  /**
   * The haze's exp² density, per m (the fog's): AO belongs to a surface, so the fog in front of it
   * hides it the way it hides the surface.
   */
  haze: Node<'float'> = float(0),
): AoEffect {
  const strength = uniform(params.strength);
  const intensity = uniform(params.intensity);
  const radius = uniform(params.radiusM);
  const bias = uniform(params.bias);
  const blurSharpness = uniform(params.blurSharpness);
  const show = uniform(0);
  const built: { dispose(): void }[] = [];

  return {
    id: 'ao',
    stage: 'hdr',
    order: 10,
    tiers: AO_TIERS,
    enabled: true,
    params: { strength, intensity, radius, bias, show },
    build(input, ctx) {
      const config = ctx.quality.post.ao;
      if (!config || !ctx.scene || !ctx.camera) return input;
      const camera = ctx.camera;
      const depth = ctx.scene.getTextureNode('depth');
      const projectionInverse = uniform(camera.projectionMatrixInverse);
      // SSAONode only ever calls `normalNode.sample(uv)`.
      const normals = {
        sample: (at: Node<'vec2'>) =>
          vec4(getNormalFromDepth(at, depth.value as unknown as Node, projectionInverse), 1),
      } as unknown as Node;
      const occlusion = new SSAONode(depth, normals, camera);
      occlusion.resolutionScale = config.resolution;
      occlusion.samples.value = config.samples;
      occlusion.radius = radius;
      occlusion.intensity = intensity;
      occlusion.bias = bias;
      occlusion.blurSharpness = blurSharpness;
      built.push(occlusion);
      const ao = occlusion.getTextureNode();
      const near = reference('near', 'float', camera);
      const far = reference('far', 'float', camera);
      const composite = Fn(([color]: [Node<'vec4'>]) => {
        const value = ao.sample(uv()).r;
        const distance = perspectiveDepthToViewZ(depth.sample(uv()).r, near, far).negate();
        const h = haze.mul(distance);
        const weight = strength
          .mul(float(1).sub(smoothstep(params.fadeStartM, params.fadeEndM, distance)))
          .mul(exp(h.mul(h).negate()));
        const shaded = color.rgb.mul(mix(float(1), value, weight));
        return vec4(mix(shaded, vec3(value), min(show, 1)), color.a);
      });
      return composite(input);
    },
    dispose() {
      for (const d of built) d.dispose();
      built.length = 0;
    },
  };
}
