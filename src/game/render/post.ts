import { POST_TUNING } from '@content/tuning/post';
import { createGrainEffect } from '@engine/render/post/grain';
import type { PostEffect } from '@engine/render/post/pipeline';
import { createVignetteEffect } from '@engine/render/post/vignette';

export const POST_EXPOSURE = POST_TUNING.exposure;

/** The game's post effect stack (ARCHITECTURE §9.2). Later phases add GTAO, fog, bloom, LUT, AA. */
export function createGamePostEffects(): PostEffect[] {
  return [createGrainEffect(POST_TUNING.grain), createVignetteEffect(POST_TUNING.vignette)];
}
