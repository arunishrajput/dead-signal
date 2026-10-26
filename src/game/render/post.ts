import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import { FOG_TUNING } from '@content/tuning/fog';
import { POST_TUNING } from '@content/tuning/post';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import { createGrainEffect } from '@engine/render/post/grain';
import type { PostEffect } from '@engine/render/post/pipeline';
import { createVignetteEffect } from '@engine/render/post/vignette';
import type { VolumetricSource, Volumetrics } from '@engine/render/post/volumetric';
import { createVolumetrics } from '@engine/render/post/volumetric';
import type { Weather } from '@game/atmosphere/weather';

export const POST_EXPOSURE = POST_TUNING.exposure;

export type GamePost = {
  /** The effect stack, in no particular order (stages and orders sort it). */
  readonly effects: PostEffect[];
  /** The torch and the lamps register here (P7.3). */
  readonly volumetrics: Volumetrics;
};

/** How the torch shows in the volume: its beam (not its spill), brighter. */
export const TORCH_VOLUME: VolumetricSource = {
  coneScale: 1 / FLASHLIGHT_TUNING.spillScale,
  intensity: POST_TUNING.volumetric.torch.intensity,
};

/** How the lamps (the light pool) show in the volume. */
export const LAMP_VOLUME: VolumetricSource = { intensity: POST_TUNING.volumetric.lamps.intensity };

/** The game's post effect stack (ARCHITECTURE §9.2). Later phases add GTAO, bloom, LUT, AA. */
export function createGamePost(): GamePost {
  const volumetrics = createVolumetrics(POST_TUNING.volumetric);
  return {
    effects: [
      volumetrics.effect,
      createGrainEffect(POST_TUNING.grain),
      createVignetteEffect(POST_TUNING.vignette),
    ],
    volumetrics,
  };
}

/** Where the eye is: under a roof the weather's haze, rain and ground fog mostly stay outside. */
export type MediumEye = {
  readonly position: { readonly x: number; readonly y: number; readonly z: number };
  covered(x: number, y: number, z: number): boolean;
};

/**
 * Feeds the volume's medium from the weather every frame (`update`, after the weather): haze and
 * rain scatter everywhere, the fog's ground layer near the valley floor; under a shelter (P7.4)
 * it thins to `indoor` of that over `indoorFadeS`. Debug: `__DS__.state().volumetric`,
 * `__DS__.volumetric.{packed(), set(patch)}`, the Volumetric panel folder.
 */
export function registerVolumetricMedium(
  scheduler: Scheduler,
  weather: Weather,
  volumetrics: Volumetrics,
  eye: MediumEye,
): () => void {
  const t = POST_TUNING.volumetric;
  const { medium } = volumetrics;
  medium.baseY.value = FOG_TUNING.baseY;
  let inside = 0;
  const removers = [
    scheduler.register({
      id: 'render.volumetricMedium',
      phase: 'update',
      order: -10,
      enabled: true,
      update: (_ctx, dt) => {
        const w = weather.values;
        const p = eye.position;
        const target = eye.covered(p.x, p.y, p.z) ? 1 : 0;
        inside +=
          Math.sign(target - inside) * Math.min(Math.abs(target - inside), dt / t.indoorFadeS);
        const k = 1 - (1 - t.indoor) * inside;
        medium.density.value = (w.fogDensity * t.hazeScatter + w.rain * t.rain) * k;
        medium.layer.value = w.fogLayer * t.layerScatter * k;
        medium.layerHeightM.value = w.fogLayerHeightM;
        medium.haze.value = w.fogDensity;
      },
    }),
    exposeDebugState('volumetric', () => ({
      lights: volumetrics.packed,
      density: medium.density.value,
      layer: medium.layer.value,
      inside,
    })),
    exposeDebug('volumetric', {
      packed: () => volumetrics.packed,
      set: (patch: { readonly intensity?: number; readonly anisotropy?: number }) => {
        if (patch.intensity !== undefined) volumetrics.params.intensity.value = patch.intensity;
        if (patch.anisotropy !== undefined) volumetrics.params.anisotropy.value = patch.anisotropy;
      },
    }),
    registerDebugFolder('Volumetric', {
      intensity: {
        kind: 'number',
        min: 0,
        max: 5,
        step: 0.05,
        get: () => volumetrics.params.intensity.value,
        set: (v) => {
          volumetrics.params.intensity.value = v;
        },
      },
      anisotropy: {
        kind: 'number',
        min: -0.5,
        max: 0.95,
        step: 0.05,
        get: () => volumetrics.params.anisotropy.value,
        set: (v) => {
          volumetrics.params.anisotropy.value = v;
        },
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
