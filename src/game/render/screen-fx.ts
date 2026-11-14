import { POST_TUNING } from '@content/tuning/post';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { GamePost } from './post';

type FearTuning = typeof POST_TUNING.fear;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};

/** GDD §7.8: the heart rate for a fear of 0 (rest) … 1 (panic). */
export function fearBpm(fear: number, t: FearTuning = POST_TUNING.fear): number {
  return t.bpm.rest + (t.bpm.max - t.bpm.rest) * clamp01(fear);
}

/**
 * How strongly the screen reacts at a heart rate (GDD §7.8: effects from 100 BPM): `dread` drives
 * the vignette and the desaturation, `fringe` (later, from `fringeFromBpm`) the chromatic pulse.
 */
export function fearLevels(
  bpm: number,
  t: FearTuning = POST_TUNING.fear,
): { readonly dread: number; readonly fringe: number } {
  return {
    dread: smooth(t.effectsFromBpm, t.bpm.max, bpm),
    fringe: smooth(t.fringeFromBpm, t.bpm.max, bpm),
  };
}

/** One beat's shape at `phase` (0–1 through the beat): a sharp "lub" then a softer "dub". */
export function heartbeatPulse(phase: number, t: FearTuning = POST_TUNING.fear): number {
  const p = phase - Math.floor(phase);
  const bump = (at: number): number => {
    // The nearest distance round the cycle, so a bump near 0 also shows just before 1.
    const d = Math.min(Math.abs(p - at), 1 - Math.abs(p - at)) / t.pulse.width;
    return Math.exp(-d * d);
  };
  return Math.min(1, bump(0) + t.pulse.dubGain * bump(t.pulse.dubAt));
}

/** Eases `current` toward `target` with time constant `tauS` (frame-rate independent). */
export function approach(current: number, target: number, tauS: number, dt: number): number {
  return tauS <= 0 ? target : current + (target - current) * (1 - Math.exp(-dt / tauS));
}

export type ScreenFx = {
  /** The placeholder fear (0–1) the screen follows; P14's Dhadkan system will drive it. */
  setFear(target: number): void;
  /** Radio static (0–1): P9/P15's radio events. */
  setStatic(target: number): void;
  /** Other Kalaghat's look (0–1), a stub until P17. */
  setOther(target: number): void;
  /** The dark of a hiding place (0–1, P14.7): the vignette closes by this. */
  setShade(target: number): void;
  /** The story's fade to black (P15.3): 0 clear … 1 black, applied at once (the caller ramps). */
  setFade(value: number): void;
  readonly values: {
    readonly fear: number;
    readonly bpm: number;
    /** Where the heart is in its beat, 0–1 (0: the lub; the audio's heartbeat follows it). */
    readonly phase: number;
    readonly pulse: number;
    readonly static: number;
    readonly other: number;
    readonly shade: number;
    readonly fade: number;
  };
};

/**
 * The fear- and radio-reactive screen (P8.2): every frame (`update`), the fear eases toward its
 * target and sets the heart rate; the heartbeat's phase runs at that rate. From 100 BPM the
 * vignette closes in and the colour drains; from `fringeFromBpm` the chromatic fringe pulses with
 * each beat (High+, where the tier has the aberration). Radio static and Other Kalaghat's orange
 * haze go to the lens pass on every tier. Photosensitivity mode thins the static's snow.
 * Debug: the Screen panel folder, `__DS__.screenFx.set({ fear, static, other })`,
 * `__DS__.state().screenFx`.
 */
export function registerScreenFx(
  scheduler: Scheduler,
  post: GamePost,
  options: { readonly gentle: () => boolean },
): { readonly fx: ScreenFx; readonly dispose: () => void } {
  const t = POST_TUNING.fear;
  const v = POST_TUNING.vignette;
  const { lens, grade, vignette } = post;
  const target = { fear: 0, static: 0, other: 0, shade: 0 };
  const values = {
    fear: 0,
    bpm: t.bpm.rest as number,
    phase: 0,
    pulse: 0,
    static: 0,
    other: 0,
    shade: 0,
    fade: 0,
  };

  const fx: ScreenFx = {
    setFear: (x) => {
      target.fear = clamp01(x);
    },
    setStatic: (x) => {
      target.static = clamp01(x);
    },
    setOther: (x) => {
      target.other = clamp01(x);
    },
    setShade: (x) => {
      target.shade = clamp01(x);
    },
    setFade: (x) => {
      values.fade = clamp01(x);
    },
    values,
  };

  const removers = [
    scheduler.register({
      id: 'render.screenFx',
      phase: 'update',
      enabled: true,
      update: (_ctx, dt) => {
        values.fear = approach(values.fear, target.fear, t.smoothingS, dt);
        values.bpm = fearBpm(values.fear, t);
        values.phase = (values.phase + (dt * values.bpm) / 60) % 1;
        values.pulse = heartbeatPulse(values.phase, t);
        values.other = approach(values.other, target.other, t.other.smoothingS, dt);
        values.static = approach(
          values.static,
          Math.max(target.static, values.other * t.other.static),
          t.staticSmoothingS,
          dt,
        );
        const { dread, fringe } = fearLevels(values.bpm, t);
        // Vignette: closes in and darkens, a little more on each beat.
        values.shade = approach(values.shade, target.shade, t.shadeSmoothingS, dt);
        // Fear closes it (more on each beat); a hiding place's dark closes it as far, at least.
        const close = Math.max(dread * (1 + t.vignette.pulse * values.pulse), values.shade);
        vignette.params.strength.value =
          v.strength + (1 - v.strength) * t.vignette.strength * close;
        const scale = 1 - (1 - t.vignette.radiusScale) * close;
        vignette.params.innerRadius.value = v.innerRadius * scale;
        vignette.params.outerRadius.value = v.outerRadius * scale;
        grade.desaturate.value = t.desaturate * dread;
        lens.params.fringePx.value =
          fringe * (t.chromaticPx.base + t.chromaticPx.pulse * values.pulse);
        lens.params.static.value = values.static;
        lens.params.snow.value = POST_TUNING.lens.vhs.snow * (options.gentle() ? t.gentleSnow : 1);
        const o = values.other;
        // The story's fade takes the whole image (tint and lift) toward black.
        const keep = 1 - values.fade;
        lens.params.tint.value.set(
          (1 + (t.other.tint[0] - 1) * o) * keep,
          (1 + (t.other.tint[1] - 1) * o) * keep,
          (1 + (t.other.tint[2] - 1) * o) * keep,
        );
        lens.params.lift.value.set(
          t.other.lift[0] * o * keep,
          t.other.lift[1] * o * keep,
          t.other.lift[2] * o * keep,
        );
      },
    }),
    exposeDebug('screenFx', {
      set: (patch: {
        readonly fear?: number;
        readonly static?: number;
        readonly other?: number;
      }) => {
        if (patch.fear !== undefined) fx.setFear(patch.fear);
        if (patch.static !== undefined) fx.setStatic(patch.static);
        if (patch.other !== undefined) fx.setOther(patch.other);
      },
      values: () => ({ ...values }),
    }),
    exposeDebugState('screenFx', () => ({ ...values })),
    registerDebugFolder('Screen', {
      fear: {
        kind: 'number',
        min: 0,
        max: 1,
        step: 0.01,
        get: () => target.fear,
        set: fx.setFear,
      },
      static: {
        kind: 'number',
        min: 0,
        max: 1,
        step: 0.01,
        get: () => target.static,
        set: fx.setStatic,
      },
      other: {
        kind: 'number',
        min: 0,
        max: 1,
        step: 0.01,
        get: () => target.other,
        set: fx.setOther,
      },
    }),
  ];
  return {
    fx,
    dispose: () => {
      for (const remove of removers) remove();
    },
  };
}
