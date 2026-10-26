/**
 * Wind (ARCHITECTURE §9.1, P5.6): one global wind shared by vegetation (and later rain and audio).
 * A direction that wanders slowly, a base strength, and gusts: a field of smooth noise that
 * travels downwind, so a gust is seen moving across the forest. The gust field is sampled from
 * the shared noise texture on the GPU (`windStrengthNode`) and from the same bytes on the CPU
 * (`at`), so what the audio hears matches what the trees do.
 */
import { sampleNoiseRgba } from '@engine/procgen/periodic-noise';
import { float, smoothstep, uniform } from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { Vector2 } from 'three/webgpu';
import { NOISE_CELLS, NOISE_PX, noiseTex, noiseTextureData } from './tsl/noise-texture';

export type WindSettings = {
  /** Where the wind blows towards, degrees from +z towards +x. */
  readonly directionDeg: number;
  /** Base strength: 0 calm, 1 a stiff wind (vegetation scales its sway by it). */
  readonly strength: number;
  readonly gust: {
    /** How much a gust adds on top of the base, as a fraction of it. */
    readonly amount: number;
    /** Size of the gust pattern, m. */
    readonly scaleM: number;
    /** How fast gusts travel downwind, m/s. */
    readonly speedMps: number;
  };
  /** The direction swings about ±deg over roughly `periodS`. */
  readonly wander: { readonly deg: number; readonly periodS: number };
};

export type WindUniforms = {
  /** Unit vector (x, z) the wind blows towards. */
  readonly direction: UniformNode<'vec2', Vector2>;
  readonly strength: UniformNode<'float', number>;
  readonly gustAmount: UniformNode<'float', number>;
  readonly gustScaleM: UniformNode<'float', number>;
  /** How far the gust field has travelled (x, z), m. */
  readonly offset: UniformNode<'vec2', Vector2>;
  /** Wind time, s (flutter phases); stops while the game is paused. */
  readonly time: UniformNode<'float', number>;
};

export type Wind = {
  readonly uniforms: WindUniforms;
  readonly settings: WindSettings;
  /** Changes settings (debug); takes effect on the next update. */
  set(
    patch: Partial<Omit<WindSettings, 'gust' | 'wander'>> & {
      readonly gust?: Partial<WindSettings['gust']>;
    },
  ): void;
  /** Sets the base strength alone, without allocating (the weather sets it every frame). */
  setStrength(strength: number): void;
  /** Advances wind time by `dtS` (the scheduler's update phase). */
  update(dtS: number): void;
  /** The wind's strength at (x, z) now, gusts included (≥ 0). Same as the shader. */
  at(x: number, z: number): number;
  readonly timeS: number;
};

/** The second gust octave: its scale relative to the first, and its noise offset. */
const GUST_OCTAVE_SCALE = 0.37;
const GUST_OCTAVE_OFFSET = 7;
/** Gusts are where the blended noise climbs between these (most of the field is a lull). */
const GUST_FROM = 0.45;
const GUST_TO = 0.72;
/** A gust's average share, so the mean strength stays near the base. */
const GUST_MEAN = 0.3;
/** The direction's second, faster swing: this many times the first's rate. */
const WANDER_RATIO = 2.7;

function smoothstepCpu(e0: number, e1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
}

export function createWind(initial: WindSettings): Wind {
  // Our own copy: `setStrength` writes into it.
  let settings: { -readonly [K in keyof WindSettings]: WindSettings[K] } = { ...initial };
  let timeS = 0;
  const direction = new Vector2();
  const offset = new Vector2();
  const uniforms: WindUniforms = {
    direction: uniform(direction),
    strength: uniform(settings.strength),
    gustAmount: uniform(settings.gust.amount),
    gustScaleM: uniform(settings.gust.scaleM),
    offset: uniform(offset),
    time: uniform(0),
  };
  const aim = (): void => {
    const { deg, periodS } = settings.wander;
    const phase = (2 * Math.PI * timeS) / periodS;
    const swing = deg * (0.6 * Math.sin(phase) + 0.4 * Math.sin(phase * WANDER_RATIO + 1.3));
    const a = ((settings.directionDeg + swing) * Math.PI) / 180;
    direction.set(Math.sin(a), Math.cos(a));
  };
  aim();
  const noise = noiseTextureData();
  const sample = (x: number, z: number, scaleM: number, shift: number, channel: number): number =>
    sampleNoiseRgba(
      noise,
      NOISE_PX,
      x / (scaleM * NOISE_CELLS) + shift * 0.371,
      z / (scaleM * NOISE_CELLS) + shift * 0.619,
      channel,
    );

  return {
    uniforms,
    get settings() {
      return settings;
    },
    set(patch) {
      settings = {
        ...settings,
        ...patch,
        gust: { ...settings.gust, ...patch.gust },
      };
      uniforms.strength.value = settings.strength;
      uniforms.gustAmount.value = settings.gust.amount;
      uniforms.gustScaleM.value = settings.gust.scaleM;
      aim();
    },
    setStrength(strength) {
      settings.strength = strength;
      uniforms.strength.value = strength;
    },
    update(dtS) {
      timeS += dtS;
      aim();
      offset.x += direction.x * settings.gust.speedMps * dtS;
      offset.y += direction.y * settings.gust.speedMps * dtS;
      uniforms.time.value = timeS;
    },
    at(x, z) {
      const px = x - offset.x;
      const pz = z - offset.y;
      const scale = settings.gust.scaleM;
      const g =
        0.65 * sample(px, pz, scale, 0, 0) +
        0.35 * sample(px, pz, scale * GUST_OCTAVE_SCALE, GUST_OCTAVE_OFFSET, 1);
      const gust = smoothstepCpu(GUST_FROM, GUST_TO, g);
      return Math.max(0, settings.strength * (1 + settings.gust.amount * (gust - GUST_MEAN)));
    },
    get timeS() {
      return timeS;
    },
  };
}

/**
 * TSL: the wind's strength at world position `xz`, gusts included (≥ 0), the same as `Wind.at`.
 * Samples mip 0 explicitly, so it works in vertex shaders and inside branches.
 */
export function windStrengthNode(u: WindUniforms, xz: Node<'vec2'>): Node<'float'> {
  const p = xz.sub(u.offset);
  const g = noiseTex(p, u.gustScaleM, 0, 0)
    .x.mul(0.65)
    .add(noiseTex(p, u.gustScaleM.mul(GUST_OCTAVE_SCALE), GUST_OCTAVE_OFFSET, 0).y.mul(0.35));
  const gust = smoothstep(GUST_FROM, GUST_TO, g);
  return u.strength.mul(float(1).add(u.gustAmount.mul(gust.sub(GUST_MEAN)))).max(0);
}
