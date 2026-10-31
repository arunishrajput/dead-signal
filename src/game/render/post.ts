import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import { FOG_TUNING } from '@content/tuning/fog';
import { POST_TUNING } from '@content/tuning/post';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { DebugFolder } from '@engine/debug/panel';
import { registerDebugFolder } from '@engine/debug/panel';
import { createAntiAliasingEffect } from '@engine/render/post/aa';
import type { AoEffect } from '@engine/render/post/ao';
import { createAoEffect } from '@engine/render/post/ao';
import type { BloomEffect } from '@engine/render/post/bloom';
import { createBloomEffect } from '@engine/render/post/bloom';
import type { GradeEffect, GradeParams } from '@engine/render/post/grade';
import { createGradeEffect } from '@engine/render/post/grade';
import { createGrainEffect } from '@engine/render/post/grain';
import type { LensEffect } from '@engine/render/post/lens';
import { createLensEffect } from '@engine/render/post/lens';
import type { MotionBlurEffect } from '@engine/render/post/motion-blur';
import { createMotionBlurEffect } from '@engine/render/post/motion-blur';
import type { PostEffect } from '@engine/render/post/pipeline';
import { createTraaEffect } from '@engine/render/post/traa';
import type { VignetteEffect } from '@engine/render/post/vignette';
import { createVignetteEffect } from '@engine/render/post/vignette';
import type { VolumetricSource, Volumetrics } from '@engine/render/post/volumetric';
import { createVolumetrics } from '@engine/render/post/volumetric';
import type { Weather } from '@game/atmosphere/weather';
import type { UniformNode } from 'three/webgpu';

export const POST_EXPOSURE = POST_TUNING.exposure;

export type GamePost = {
  /** The effect stack, in no particular order (stages and orders sort it). */
  readonly effects: PostEffect[];
  /** The torch and the lamps register here (P7.3). */
  readonly volumetrics: Volumetrics;
  readonly ao: AoEffect;
  readonly bloom: BloomEffect;
  readonly grade: GradeEffect;
  readonly lens: LensEffect;
  readonly motionBlur: MotionBlurEffect;
  readonly vignette: VignetteEffect;
};

/** How the torch shows in the volume: its beam (not its spill), brighter. */
export const TORCH_VOLUME: VolumetricSource = {
  coneScale: 1 / FLASHLIGHT_TUNING.spillScale,
  intensity: POST_TUNING.volumetric.torch.intensity,
};

/** How the lamps (the light pool) show in the volume. */
export const LAMP_VOLUME: VolumetricSource = {
  intensity: POST_TUNING.volumetric.lamps.intensity,
  samples: POST_TUNING.volumetric.lamps.samples,
};

/** The game's post effect stack (ARCHITECTURE §9.2). */
export function createGamePost(): GamePost {
  const volumetrics = createVolumetrics(POST_TUNING.volumetric);
  // The AO fades behind the same haze the volume reads (the weather's fog density).
  const ao = createAoEffect(POST_TUNING.ao, volumetrics.medium.haze);
  const bloom = createBloomEffect(POST_TUNING.bloom);
  const grade = createGradeEffect(POST_TUNING.grade);
  const lens = createLensEffect(POST_TUNING.lens);
  const motionBlur = createMotionBlurEffect(POST_TUNING.motionBlur);
  const vignette = createVignetteEffect(POST_TUNING.vignette);
  return {
    effects: [
      motionBlur,
      ao,
      volumetrics.effect,
      bloom,
      createTraaEffect(),
      grade,
      createAntiAliasingEffect(),
      lens,
      createGrainEffect(POST_TUNING.grain),
      vignette,
    ],
    volumetrics,
    ao,
    bloom,
    grade,
    lens,
    motionBlur,
    vignette,
  };
}

type Uniforms = Readonly<Record<string, UniformNode<'float', number>>>;

/** A panel folder of sliders over an effect's float uniforms. */
function uniformFolder(
  uniforms: Uniforms,
  ranges: Readonly<Record<string, readonly [min: number, max: number, step: number]>>,
): DebugFolder {
  const folder: Record<string, DebugFolder[string]> = {};
  for (const [key, [min, max, step]] of Object.entries(ranges)) {
    const u = uniforms[key];
    if (!u) continue;
    folder[key] = {
      kind: 'number',
      min,
      max,
      step,
      get: () => u.value,
      set: (v) => {
        u.value = v;
      },
    };
  }
  return folder;
}

/**
 * Tuning for the post effects' parameters (P8.1): a panel folder each, and
 * `__DS__.postParams.{get(), set(id, patch)}` for scripts. Toggles are the Post folder's.
 */
export function registerPostTuning(post: GamePost): () => void {
  const params: Readonly<Record<string, Uniforms>> = {
    ao: post.ao.params,
    bloom: post.bloom.params,
    lens: { distortion: post.lens.params.distortion, chromaticPx: post.lens.params.chromaticPx },
    motionBlur: post.motionBlur.params,
  };
  const grade = (patch: Partial<GradeParams>): void =>
    post.grade.setParams({ ...post.grade.params, ...patch });
  const gradeNumber = (
    key: 'saturation' | 'warmKeep' | 'contrast' | 'pivot',
    min: number,
    max: number,
  ): DebugFolder[string] => ({
    kind: 'number',
    min,
    max,
    step: 0.01,
    get: () => post.grade.params[key],
    set: (v) => grade({ [key]: v }),
  });
  const removers = [
    registerDebugFolder(
      'AO',
      uniformFolder(post.ao.params, {
        strength: [0, 1, 0.05],
        intensity: [0, 6, 0.1],
        radius: [0.1, 4, 0.05],
        bias: [0, 0.5, 0.01],
        show: [0, 1, 1],
      }),
    ),
    registerDebugFolder(
      'Bloom',
      uniformFolder(post.bloom.params, {
        strength: [0, 3, 0.05],
        radius: [0, 1, 0.05],
        threshold: [0, 4, 0.05],
        knee: [0.01, 2, 0.01],
      }),
    ),
    registerDebugFolder('Grade', {
      intensity: {
        kind: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        get: () => post.grade.intensity.value,
        set: (v) => {
          post.grade.intensity.value = v;
        },
      },
      saturation: gradeNumber('saturation', 0, 1.5),
      warmKeep: gradeNumber('warmKeep', 0, 1),
      contrast: gradeNumber('contrast', 0.5, 2),
      pivot: gradeNumber('pivot', 0.1, 0.9),
    }),
    registerDebugFolder(
      'Lens',
      uniformFolder(params.lens ?? {}, { distortion: [0, 0.2, 0.005], chromaticPx: [0, 8, 0.1] }),
    ),
    registerDebugFolder(
      'Motion blur',
      uniformFolder(post.motionBlur.params, { shutter: [0, 1, 0.05] }),
    ),
    exposeDebug('grade', { get: () => post.grade.params, set: grade }),
    exposeDebug('postParams', {
      get: () =>
        Object.fromEntries(
          Object.entries(params).map(([id, u]) => [
            id,
            Object.fromEntries(Object.entries(u).map(([k, v]) => [k, v.value])),
          ]),
        ),
      set: (id: string, patch: Readonly<Record<string, number>>) => {
        const u = params[id];
        if (!u) throw new Error(`no post params for ${id}`);
        for (const [k, v] of Object.entries(patch)) {
          const target = u[k];
          if (!target) throw new Error(`${id} has no param ${k}`);
          target.value = v;
        }
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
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
      // Of those, lighting the haze (P10.5b: interior lamps only from inside their room).
      hazed: volumetrics.hazed,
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
