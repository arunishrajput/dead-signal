import { fxaa } from 'three/addons/tsl/display/FXAANode.js';
import { smaa } from 'three/addons/tsl/display/SMAANode.js';
import type { Node } from 'three/webgpu';
import type { Backend } from '../backend';
import type { QualitySettings } from '../quality';
import { QUALITY_PRESETS, QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

/**
 * Tiers with a spatial anti-aliasing pass (PRD §6.1: FXAA on Medium, SMAA on High), and Ultra's
 * on WebGL, where TRAA costs 3× (P8.7) and SMAA stands in.
 */
const AA_TIERS = QUALITY_TIERS.filter((t) => QUALITY_PRESETS[t].post.antiAliasing !== 'none');

/** The spatial pass a tier gets on a backend, or null (none, or TRAA doing the work). */
export function spatialAntiAliasing(
  mode: QualitySettings['post']['antiAliasing'],
  backend: Backend,
): 'fxaa' | 'smaa' | null {
  if (mode === 'fxaa' || mode === 'smaa') return mode;
  return mode === 'traa' && backend === 'webgl' ? 'smaa' : null;
}

/**
 * Anti-aliasing (ldr stage, P8.3, order 200: after the grade, before the lens pass resamples the
 * picture and before the grain, so neither is smoothed away). The tier's `post.antiAliasing`:
 * FXAA (one inline pass over the graded picture drawn to a target) or SMAA (three passes: edges,
 * blend weights, blend; its output is already a texture the lens pass reads directly). Both
 * want display-referred sRGB input, which the ldr stage is (ADR-0010). Ultra's TRAA is an hdr
 * effect of its own (`traa.ts`), on WebGPU; on WebGL Ultra gets SMAA here.
 */
export function createAntiAliasingEffect(): PostEffect {
  const built: { dispose(): void }[] = [];
  return {
    id: 'aa',
    stage: 'ldr',
    order: 200,
    tiers: AA_TIERS,
    runsOn: (quality, backend) => spatialAntiAliasing(quality.post.antiAliasing, backend) !== null,
    enabled: true,
    build(input, ctx) {
      const mode = spatialAntiAliasing(ctx.quality.post.antiAliasing, ctx.backend);
      if (mode === 'fxaa') {
        const node = fxaa(input);
        built.push(node);
        return node as unknown as Node<'vec4'>;
      }
      if (mode === 'smaa') {
        const node = smaa(input);
        built.push(node);
        return node.getTextureNode() as unknown as Node<'vec4'>;
      }
      return input;
    },
    dispose() {
      for (const d of built) d.dispose();
      built.length = 0;
    },
  };
}
