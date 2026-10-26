import type { AtmosphereKey, Tint } from '@content/tuning/atmosphere';
import { ATMOSPHERE_KEYS, ATMOSPHERE_TUNING } from '@content/tuning/atmosphere';
import { TIME_TUNING } from '@content/tuning/time';
import { CALENDAR } from '@content/world/calendar';
import { MINUTES_PER_DAY, minuteOfDay } from '@engine/core/clock';
import {
  elevationDeg,
  moonDirection,
  moonIllumination,
  sunDirection,
} from '@engine/render/celestial';
import { Color, Vector3 } from 'three/webgpu';
import { nightOf } from './time';

/** Every colour is linear RGB with its intensity folded in. */
export type AtmosphereState = {
  /** Unit vectors toward the sun and the moon (world). */
  readonly sun: Vector3;
  readonly moon: Vector3;
  sunElevationDeg: number;
  moonElevationDeg: number;
  /** [0, 1): 0 new, 0.5 full. */
  moonPhase: number;
  /** Lit fraction of the disc. */
  moonIllumination: number;
  /** 0 night … 1 the sun's light rules (twilight in between). */
  dayness: number;
  /** Sky: Preetham scale, night gradient (moonlit sky added), glow, stars. */
  day: number;
  readonly zenith: Vector3;
  readonly horizon: Vector3;
  readonly glow: Vector3;
  stars: number;
  readonly cloudAmbient: Vector3;
  readonly cloudLight: Vector3;
  /** Direct light from the sun and from the moon. */
  readonly sunLight: Vector3;
  readonly moonLight: Vector3;
  /** The moon disc's radiance and halo. */
  readonly moonDisc: Vector3;
  readonly moonHalo: Vector3;
  /** The body that lights the scene now (the sun, or the moon at night) and its light. */
  readonly keyDirection: Vector3;
  readonly keyLight: Vector3;
  keyIsSun: boolean;
  readonly hemiSky: Vector3;
  readonly hemiGround: Vector3;
  readonly fog: Vector3;
  exposure: number;
};

type TintKey = {
  [K in keyof AtmosphereKey]: AtmosphereKey[K] extends Tint ? K : never;
}[keyof AtmosphereKey];
const TINTS = [
  'zenith',
  'horizon',
  'glow',
  'cloudAmbient',
  'sun',
  'hemiSky',
  'hemiGround',
  'fog',
] as const satisfies readonly TintKey[];

const _c = new Color();

/** A tint as linear RGB × intensity, written into `out`. */
export function tintToLinear(tint: Tint, out: Vector3): Vector3 {
  _c.set(tint[0]);
  return out.set(_c.r * tint[1], _c.g * tint[1], _c.b * tint[1]);
}

const smoothstep = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * The moon's phase at `minutes`: night N's phase from its dusk to dawn, then moving forward to
 * night N + 1's during the (skipped) day, so the moon never jumps while anyone watches.
 */
export function moonPhaseAt(minutes: number): number {
  const phases = CALENDAR.moonPhases;
  const last = phases.length - 1;
  const night = nightOf(minutes);
  const a = phases[Math.min(last, Math.max(0, night))] as number;
  const b = phases[Math.min(last, Math.max(0, night + 1))] as number;
  const m = minuteOfDay(minutes);
  const { dawnMin, duskMin } = TIME_TUNING;
  if (m < dawnMin || m >= duskMin || night < 0) return a;
  const t = (m - dawnMin) / (duskMin - dawnMin);
  return (a + ((((b - a) % 1) + 1) % 1) * t) % 1;
}

export type Atmosphere = {
  readonly state: AtmosphereState;
  /** Recomputes the state for game time `minutes` (since day 0). No allocation. */
  update(minutes: number): void;
};

const v3 = (): Vector3 => new Vector3();

export function createAtmosphere(): Atmosphere {
  // Keys converted to linear once.
  const keys = ATMOSPHERE_KEYS.map((k) => {
    const tints = {} as Record<(typeof TINTS)[number], Vector3>;
    for (const name of TINTS) tints[name] = tintToLinear(k[name], new Vector3());
    return { k, tints };
  });
  const moon = ATMOSPHERE_TUNING.moon;
  const moonLight = tintToLinear(moon.light, v3());
  const moonDisc = tintToLinear(moon.disc, v3());
  const moonHalo = tintToLinear(moon.halo, v3());
  const moonSkyZenith = tintToLinear(moon.skyZenith, v3());
  const moonSkyHorizon = tintToLinear(moon.skyHorizon, v3());
  const clouds = ATMOSPHERE_TUNING.clouds;

  const state: AtmosphereState = {
    sun: v3(),
    moon: v3(),
    sunElevationDeg: 0,
    moonElevationDeg: 0,
    moonPhase: 0,
    moonIllumination: 0,
    dayness: 0,
    day: 0,
    zenith: v3(),
    horizon: v3(),
    glow: v3(),
    stars: 0,
    cloudAmbient: v3(),
    cloudLight: v3(),
    sunLight: v3(),
    moonLight: v3(),
    moonDisc: v3(),
    moonHalo: v3(),
    keyDirection: v3(),
    keyLight: v3(),
    keyIsSun: true,
    hemiSky: v3(),
    hemiGround: v3(),
    fog: v3(),
    exposure: 1,
  };

  const sample = (elev: number): void => {
    let i = 0;
    while (i < keys.length - 2 && (keys[i + 1] as (typeof keys)[number]).k.elevDeg <= elev) i++;
    const a = keys[i] as (typeof keys)[number];
    const b = keys[i + 1] as (typeof keys)[number];
    const t = Math.min(1, Math.max(0, (elev - a.k.elevDeg) / (b.k.elevDeg - a.k.elevDeg)));
    state.day = a.k.day + (b.k.day - a.k.day) * t;
    state.stars = a.k.stars + (b.k.stars - a.k.stars) * t;
    state.exposure = a.k.exposure + (b.k.exposure - a.k.exposure) * t;
    state.zenith.lerpVectors(a.tints.zenith, b.tints.zenith, t);
    state.horizon.lerpVectors(a.tints.horizon, b.tints.horizon, t);
    state.glow.lerpVectors(a.tints.glow, b.tints.glow, t);
    state.cloudAmbient.lerpVectors(a.tints.cloudAmbient, b.tints.cloudAmbient, t);
    state.sunLight.lerpVectors(a.tints.sun, b.tints.sun, t);
    state.hemiSky.lerpVectors(a.tints.hemiSky, b.tints.hemiSky, t);
    state.hemiGround.lerpVectors(a.tints.hemiGround, b.tints.hemiGround, t);
    state.fog.lerpVectors(a.tints.fog, b.tints.fog, t);
  };

  return {
    state,
    update(minutes) {
      sunDirection(minutes, CALENDAR, state.sun);
      state.moonPhase = moonPhaseAt(minutes);
      moonDirection(minutes, state.moonPhase, CALENDAR, state.moon);
      state.sunElevationDeg = elevationDeg(state.sun);
      state.moonElevationDeg = elevationDeg(state.moon);
      state.moonIllumination = moonIllumination(state.moonPhase);
      sample(state.sunElevationDeg);
      // Twilight: the moon's light only counts once the sun's has gone.
      state.dayness = smoothstep(-8, -2, state.sunElevationDeg);
      const night = 1 - state.dayness;
      const up = Math.max(0, state.moon.y);
      // Moonlight dims through more air near the horizon.
      const moonUp = smoothstep(-1, 8, state.moonElevationDeg) * (0.4 + 0.6 * up);
      state.moonLight.copy(moonLight).multiplyScalar(state.moonIllumination * moonUp * night);
      const moonSky = state.moonIllumination * smoothstep(-2, 25, state.moonElevationDeg) * night;
      state.zenith.addScaledVector(moonSkyZenith, moonSky);
      state.horizon.addScaledVector(moonSkyHorizon, moonSky);
      state.fog.addScaledVector(moonSkyHorizon, moonSky);
      state.moonDisc.copy(moonDisc).multiplyScalar(0.15 + 0.85 * night);
      state.moonHalo.copy(moonHalo).multiplyScalar(state.moonIllumination * night);
      // The key light: whichever body gives more light; they hand over in twilight, when both
      // are dark, so the direction never jumps while lit.
      const sunI = state.sunLight.x + state.sunLight.y + state.sunLight.z;
      const moonI = state.moonLight.x + state.moonLight.y + state.moonLight.z;
      // Neither lit (a moonless night): keep the higher one, never a body below the ground.
      state.keyIsSun = sunI === moonI ? state.sun.y >= state.moon.y : sunI > moonI;
      state.keyDirection.copy(state.keyIsSun ? state.sun : state.moon);
      state.keyLight.copy(state.keyIsSun ? state.sunLight : state.moonLight);
      state.cloudLight
        .copy(state.sunLight)
        .multiplyScalar(clouds.sunLit)
        .addScaledVector(state.moonLight, clouds.moonLit);
    },
  };
}

/** Minutes since day 0 for `night` at time of day `minuteOfDay` (debug, tests). */
export function nightTime(night: number, minuteOfDayValue: number): number {
  const day = minuteOfDayValue >= TIME_TUNING.duskMin ? night : night + 1;
  return day * MINUTES_PER_DAY + minuteOfDayValue;
}
