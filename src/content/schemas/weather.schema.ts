import { z } from 'zod';

/**
 * The monsoon's weather (P7.1, GDD §6.3): a handful of states, each a set of parameters the world
 * reads (sky, light, rain, wetness, fog, wind, lightning), blended when the weather changes.
 */
export const WEATHER_IDS = ['clear', 'overcast', 'drizzle', 'rain', 'storm', 'fog-bank'] as const;
export type WeatherId = (typeof WEATHER_IDS)[number];
export const WeatherIdSchema = z.enum(WEATHER_IDS);

const unit = z.number().min(0).max(1);

/** What one weather state does to the world. Densities are per metre. */
export const WeatherParamsSchema = z.object({
  /** The sky's cloud layer, 0 none … 1 closed. */
  cloudCover: unit,
  /** The key light (sun or moon) through the clouds: a multiplier on its direct light. */
  light: unit,
  /** Rain intensity, 0 dry … 1 a downpour (particles, splashes, ripples, audio, noise masking). */
  rain: unit,
  /** Where surfaces settle under this weather, 0 dry … 1 soaked (they wet and dry at a rate). */
  wetness: unit,
  /** Haze everywhere (exponential², as `FogExp2`). */
  fogDensity: z.number().min(0).max(0.1),
  /** A ground fog layer: its density at the valley floor, and how fast it thins with height. */
  fogLayer: z.number().min(0).max(0.5),
  fogLayerHeightM: z.number().min(1).max(200),
  /** Base wind strength (0 calm, 1 a stiff wind; the gusts ride on it). */
  wind: z.number().min(0).max(2),
  /** Lightning strikes a minute (real time; P7.6). */
  lightning: z.number().min(0).max(30),
});
export type WeatherParams = z.output<typeof WeatherParamsSchema>;
export type WeatherParam = keyof WeatherParams;

/** The parameters that blend when the weather changes (`wetness` is a target the surfaces chase). */
export const BLENDED_PARAMS = [
  'cloudCover',
  'light',
  'rain',
  'wetness',
  'fogDensity',
  'fogLayer',
  'fogLayerHeightM',
  'wind',
  'lightning',
] as const satisfies readonly WeatherParam[];

/** A share of a blend, [from, to] in 0–1. */
const blendWindow = z
  .tuple([unit, unit])
  .refine(([a, b]) => a < b, 'a blend window runs forward: [from, to] with from < to');

export const WeatherTuningSchema = z.object({
  states: z.record(WeatherIdSchema, WeatherParamsSchema),
  /**
   * When in a blend each parameter moves, as it **rises** (a falling one uses the mirror image,
   * [1 − to, 1 − from]): clouds gather early and clear late, rain starts late and stops early.
   */
  windows: z.record(z.enum(BLENDED_PARAMS), blendWindow),
  /** A blend's length when nobody names one, real seconds. */
  defaultBlendS: z.number().min(0),
  /**
   * Surfaces chase the weather's wetness: up at `wetPerS` × (`wetBase` + rain), down at `dryPerS`
   * (both per real second): a downpour soaks the road in under a minute; it dries over minutes.
   */
  wetPerS: z.number().gt(0),
  wetBase: z.number().min(0),
  dryPerS: z.number().gt(0),
});
export type WeatherTuning = z.output<typeof WeatherTuningSchema>;

/** `HH:MM`, 24 h. */
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24 h');

/** One change of weather in a night's schedule. */
export const WeatherEntrySchema = z.object({
  /** The time of day it starts (the night's evening, or the morning after before dawn). */
  at: hhmm,
  weather: WeatherIdSchema,
  /** How long the change takes, real seconds (default: the tuning's). */
  blendS: z.number().min(0).optional(),
});
export type WeatherEntry = z.output<typeof WeatherEntrySchema>;

/**
 * The weather of every night, in order from dusk (night 0 = the Prologue's). Each night's first
 * entry is at dusk; its last one lasts through the (skipped) day to the next dusk.
 */
export const WeatherScheduleSchema = z.array(z.array(WeatherEntrySchema).min(1)).min(1);
export type WeatherSchedule = z.output<typeof WeatherScheduleSchema>;
