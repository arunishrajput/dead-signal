import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { velocity } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { QUALITY_PRESETS, QUALITY_TIERS } from '../quality';
import type { PostEffect } from './pipeline';

/** Tiers whose anti-aliasing is temporal (PRD §6.1: Ultra; on WebGPU only, P8.7). */
const TRAA_TIERS = QUALITY_TIERS.filter((t) => QUALITY_PRESETS[t].post.antiAliasing === 'traa');

/**
 * Temporal reprojection anti-aliasing (hdr stage, P8.3, order 90: the last hdr effect, so it also
 * steadies the AO and the volumetric light's per-pixel jitter). three's `TRAANode`: the camera is
 * jittered by a Halton sequence each frame (it hooks the render pipeline), the hdr picture so far
 * is blended with its own history reprojected by the scene pass's velocity (an MRT output), with
 * the neighbourhood clamp and depth tests rejecting stale history. Blended sprites keep the
 * velocity under them (`keepSceneVelocity`), so the rain doesn't drag the road with it.
 */
export function createTraaEffect(): PostEffect {
  const built: { dispose(): void }[] = [];
  return {
    id: 'traa',
    stage: 'hdr',
    order: 90,
    tiers: TRAA_TIERS,
    // P8.7: on WebGL its history and depth copies are blits, 3× the cost (2.2 ms at 1080p):
    // Ultra takes SMAA there instead (`aa.ts`).
    runsOn: (_quality, backend) => backend === 'webgpu',
    enabled: true,
    sceneOutputs: () => ({ velocity }),
    build(input, ctx) {
      if (!ctx.scene || !ctx.camera) return input;
      const node = traa(
        input,
        ctx.scene.getTextureNode('depth'),
        ctx.scene.getTextureNode('velocity'),
        ctx.camera,
      );
      built.push(node);
      // Typed without it, but the node renders its resolve into a texture like the others.
      return (node as unknown as { getTextureNode(): Node<'vec4'> }).getTextureNode();
    },
    dispose() {
      for (const d of built) d.dispose();
      built.length = 0;
    },
  };
}
