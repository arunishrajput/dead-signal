import type {
  WeatherId,
  WeatherParam,
  WeatherParams,
  WeatherSchedule,
  WeatherTuning,
} from '@content/schemas/weather.schema';
import { BLENDED_PARAMS, WEATHER_IDS, WeatherIdSchema } from '@content/schemas/weather.schema';
import { WEATHER_TUNING } from '@content/tuning/weather';
import { WEATHER_SCHEDULE } from '@content/world/weather';
import { formatHhmm, parseHhmm } from '@engine/core/clock';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { SaveSlice } from '@engine/save/types';
import type { GameEventBus, GameEvents } from '@game/events';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';
import { z } from 'zod';
import type { GameTime } from './time';
import { nightOf, nightTime } from './time';

/** The blended parameters, mutable (the weather writes them in place every frame). */
export type WeatherValues = { -readonly [K in WeatherParam]: number };

type Window = readonly [number, number];
type Windows = Readonly<Record<WeatherParam, Window>>;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/**
 * How far a parameter has moved at blend progress `t` (0–1), eased: it moves only inside its
 * window, given for a rising value; a falling one uses the mirror image, so clouds that gather
 * early also clear late.
 */
export function windowProgress(t: number, window: Window, rising: boolean): number {
  const a = rising ? window[0] : 1 - window[1];
  const b = rising ? window[1] : 1 - window[0];
  const u = clamp01((t - a) / (b - a));
  return u * u * (3 - 2 * u);
}

/** `out` = the blend from `from` to `to` at progress `t`, each parameter in its window. */
export function blendParams(
  from: Readonly<WeatherValues>,
  to: WeatherParams,
  t: number,
  windows: Windows,
  out: WeatherValues,
): WeatherValues {
  for (const k of BLENDED_PARAMS) {
    const a = from[k];
    const b = to[k];
    out[k] = a + (b - a) * windowProgress(t, windows[k], b >= a);
  }
  return out;
}

export function copyParams(from: WeatherParams, out: WeatherValues): WeatherValues {
  for (const k of BLENDED_PARAMS) out[k] = from[k];
  return out;
}

/**
 * Surfaces chase the weather's wetness: they soak at `wetPerS` × (`wetBase` + rain) and dry at
 * `dryPerS`, never past the target. Returns the new wetness.
 */
export function chaseWetness(
  wetness: number,
  target: number,
  rain: number,
  dtS: number,
  tuning: Pick<WeatherTuning, 'wetPerS' | 'wetBase' | 'dryPerS'>,
): number {
  if (wetness < target) {
    return Math.min(target, wetness + tuning.wetPerS * (tuning.wetBase + rain) * dtS);
  }
  return Math.max(target, wetness - tuning.dryPerS * dtS);
}

/** A schedule with its times turned into minutes after midnight, once. */
export type CompiledSchedule = readonly (readonly {
  readonly minuteOfDay: number;
  readonly weather: WeatherId;
  readonly blendS: number | undefined;
}[])[];

export function compileSchedule(schedule: WeatherSchedule): CompiledSchedule {
  return schedule.map((night) =>
    night.map((e) => ({ minuteOfDay: parseHhmm(e.at), weather: e.weather, blendS: e.blendS })),
  );
}

type ScheduleEntry = CompiledSchedule[number][number];
/** Where a time falls in the schedule: `key` names the entry (night × 100 + index). */
export type SchedulePosition = { night: number; index: number; key: number };

/**
 * The schedule's entry in force at `minutes` (since day 0), written into `out`: the last one at or
 * before then in the night it falls in (the day after a night keeps its last entry; nights past
 * the schedule repeat its last night; before the first dusk, the first entry). A change of `key`
 * is a change of scheduled weather.
 */
export function scheduledAt(
  schedule: CompiledSchedule,
  minutes: number,
  out: SchedulePosition = { night: 0, index: 0, key: 0 },
): SchedulePosition {
  const n = nightOf(minutes);
  const night = Math.max(0, n);
  const entries = schedule[Math.min(night, schedule.length - 1)] ?? [];
  let index = 0;
  if (n >= 0) {
    for (let i = 0; i < entries.length; i++) {
      if (nightTime(night, (entries[i] as ScheduleEntry).minuteOfDay) <= minutes) index = i;
    }
  }
  out.night = night;
  out.index = index;
  out.key = night * 100 + index;
  return out;
}

const NO_ENTRY: ScheduleEntry = { minuteOfDay: 0, weather: 'clear', blendS: undefined };

/** What shaders read (rain, puddles, fog): `uniform()` nodes the weather writes every frame. */
export type WeatherUniforms = {
  /** The surfaces' wetness, 0 dry … 1 soaked (terrain, roads, later props). */
  readonly wetness: UniformNode<'float', number>;
  readonly rain: UniformNode<'float', number>;
  readonly fogDensity: UniformNode<'float', number>;
  readonly fogLayer: UniformNode<'float', number>;
  readonly fogLayerHeightM: UniformNode<'float', number>;
};

export type WeatherCause = GameEvents['weather:changed']['cause'];

const WeatherSaveSchema = z.object({
  /** The state it was in or blending toward. */
  weather: WeatherIdSchema,
  /** The Director (or `?weather=`) held it: the schedule stays suspended. */
  overridden: z.boolean(),
  wetness: z.number().min(0).max(1),
});
export type WeatherSave = z.output<typeof WeatherSaveSchema>;

export type Weather = {
  /** The blended parameters now (`wetness` here is the weather's target; see `wetness`). */
  readonly values: Readonly<WeatherValues>;
  /** The surfaces' wetness, chasing `values.wetness` at the tuning's rates. */
  readonly wetness: number;
  /** The state it is in, or blending toward. */
  readonly target: WeatherId;
  /** Blend progress toward `target`, 0–1 (1: settled). */
  readonly progress: number;
  /** True while the Director holds the weather (the schedule is suspended). */
  readonly overridden: boolean;
  /** The schedule's state for the current time (what `release` returns to). */
  readonly scheduled: WeatherId;
  readonly uniforms: WeatherUniforms;
  /**
   * Director: change to `id` over `blendS` real seconds (default: the tuning's) and keep it, the
   * schedule suspended until `release`.
   */
  override(id: WeatherId, blendS?: number): void;
  /** Back to the schedule: blends to its state for now. */
  release(blendS?: number): void;
  /**
   * The clock jumped (load, narrative, debug): without an override, snap to the schedule's state
   * for the new time, the surfaces as wet as it leaves them.
   */
  jumped(): void;
  /** Debug: hold the surfaces' wetness at `value` (null: follow the weather again). */
  pinWetness(value: number | null): void;
  readonly pinnedWetness: number | null;
  /** Advances blends and wetness by `dtS` real seconds and follows the schedule. */
  tick(dtS: number): void;
  readonly saveSlice: SaveSlice<WeatherSave>;
};

export type WeatherOptions = {
  readonly events: GameEventBus;
  readonly time: GameTime;
  /** `?weather=`: a state to hold from the start (the schedule suspended). */
  readonly pinned?: WeatherId | undefined;
  readonly tuning?: WeatherTuning;
  readonly schedule?: WeatherSchedule;
};

/** `?weather=`'s value as a weather id, or null (unknown ids are ignored). */
export function parseWeatherId(value: string | undefined): WeatherId | null {
  const parsed = WeatherIdSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * The weather (P7.1, ARCHITECTURE §9.4): follows the nightly schedule (`content/world/weather.ts`)
 * by game time, or holds what the Director chose; blends between states in real seconds (a blend
 * keeps going through the 23:55 hold), each parameter in its own window (clouds first, then rain);
 * the surfaces' wetness chases the weather's. Emits `weather:changed` as a change begins.
 * Allocation-free per tick.
 */
export function createWeather(options: WeatherOptions): Weather {
  const { events, time } = options;
  const tuning = options.tuning ?? WEATHER_TUNING;
  const schedule = compileSchedule(options.schedule ?? WEATHER_SCHEDULE);
  const states = tuning.states;
  const windows = tuning.windows as Windows;

  const position: SchedulePosition = { night: 0, index: 0, key: 0 };
  const scheduledNow = (): SchedulePosition => scheduledAt(schedule, time.clock.minutes, position);
  const entryOf = (at: SchedulePosition): ScheduleEntry =>
    schedule[Math.min(at.night, schedule.length - 1)]?.[at.index] ?? NO_ENTRY;

  const values = copyParams(states.clear, {} as WeatherValues);
  const from = copyParams(states.clear, {} as WeatherValues);
  let target: WeatherId = 'clear';
  let progress = 1;
  let durationS = 0;
  let wetness = 0;
  let pinnedWetness: number | null = null;
  let overridden = false;
  let scheduledKey = -1;
  const uniforms: WeatherUniforms = {
    wetness: uniform(0),
    rain: uniform(0),
    fogDensity: uniform(0),
    fogLayer: uniform(0),
    fogLayerHeightM: uniform(1),
  };
  const writeUniforms = (): void => {
    uniforms.wetness.value = pinnedWetness ?? wetness;
    uniforms.rain.value = values.rain;
    uniforms.fogDensity.value = values.fogDensity;
    uniforms.fogLayer.value = values.fogLayer;
    uniforms.fogLayerHeightM.value = values.fogLayerHeightM;
  };

  const begin = (id: WeatherId, blendS: number, cause: WeatherCause): void => {
    const previous = target;
    if (id === previous) {
      // Already there or on the way; an instant change just finishes the blend.
      if (blendS <= 0 && progress < 1) {
        progress = 1;
        copyParams(states[id], values);
      }
      return;
    }
    copyParams(values as WeatherParams, from);
    target = id;
    durationS = blendS;
    progress = blendS > 0 ? 0 : 1;
    if (progress === 1) copyParams(states[id], values);
    events.emit('weather:changed', { from: previous, to: id, blendS, cause });
  };
  /** Straight to `id`, the surfaces as wet as it leaves them. */
  const snap = (id: WeatherId, cause: WeatherCause): void => {
    begin(id, 0, cause);
    wetness = states[id].wetness;
  };
  const followSchedule = (cause: WeatherCause, blendS?: number): void => {
    const now = scheduledNow();
    scheduledKey = now.key;
    const entry = entryOf(now);
    if (blendS === 0) snap(entry.weather, cause);
    else begin(entry.weather, blendS ?? entry.blendS ?? tuning.defaultBlendS, cause);
  };

  // The start: `?weather=` held, or the schedule's state for the clock's start, settled.
  if (options.pinned) {
    overridden = true;
    snap(options.pinned, 'director');
  } else {
    followSchedule('load', 0);
  }
  writeUniforms();

  const weather: Weather = {
    values,
    get wetness() {
      return wetness;
    },
    get target() {
      return target;
    },
    get progress() {
      return progress;
    },
    get overridden() {
      return overridden;
    },
    get scheduled() {
      return entryOf(scheduledNow()).weather;
    },
    uniforms,
    override(id, blendS) {
      overridden = true;
      begin(id, blendS ?? tuning.defaultBlendS, 'director');
      if ((blendS ?? tuning.defaultBlendS) <= 0) wetness = states[id].wetness;
    },
    release(blendS) {
      if (!overridden) return;
      overridden = false;
      followSchedule('schedule', blendS);
    },
    jumped() {
      if (!overridden) followSchedule('jump', 0);
    },
    pinWetness(value) {
      pinnedWetness = value === null ? null : clamp01(value);
      writeUniforms();
    },
    get pinnedWetness() {
      return pinnedWetness;
    },
    tick(dtS) {
      if (!overridden) {
        const now = scheduledNow();
        if (now.key !== scheduledKey) {
          scheduledKey = now.key;
          const entry = entryOf(now);
          begin(entry.weather, entry.blendS ?? tuning.defaultBlendS, 'schedule');
        }
      }
      if (progress < 1 && dtS > 0) {
        progress = durationS > 0 ? Math.min(1, progress + dtS / durationS) : 1;
        // Settled: exactly the state (a blend's last step can leave a rounding error).
        if (progress === 1) copyParams(states[target], values);
        else blendParams(from, states[target], progress, windows, values);
      }
      if (dtS > 0) wetness = chaseWetness(wetness, values.wetness, values.rain, dtS, tuning);
      writeUniforms();
    },
    saveSlice: {
      key: 'weather',
      version: 1,
      schema: WeatherSaveSchema,
      serialize: () => ({ weather: target, overridden, wetness }),
      deserialize: (data) => {
        overridden = data.overridden;
        if (overridden) {
          snap(data.weather, 'load');
        } else {
          followSchedule('load', 0);
        }
        wetness = data.wetness;
        writeUniforms();
      },
    },
  };
  return weather;
}

/**
 * Runs the weather in the `update` phase before everything that reads it (it stops while the game
 * is paused), snaps it to the schedule when the clock jumps (`time:set`), and adds its debug
 * hooks: `__DS__.setWeather(id, blendS?)`, `__DS__.weather.*`, `__DS__.state().weather` and the
 * Weather panel folder. Returns the unregister function.
 */
export function registerWeather(
  scheduler: Scheduler,
  weather: Weather,
  events: GameEventBus,
  time: GameTime,
): () => void {
  let debugBlendS = 0;
  const removers = [
    scheduler.register({
      id: 'weather',
      phase: 'update',
      order: -20,
      enabled: true,
      update: (_ctx, dt) => weather.tick(dt),
    }),
    events.on('time:set', () => weather.jumped()),
    exposeDebug('setWeather', (id: WeatherId, blendS = 0) => weather.override(id, blendS)),
    exposeDebug('weather', {
      ids: () => [...WEATHER_IDS],
      override: (id: WeatherId, blendS?: number) => weather.override(id, blendS),
      release: (blendS?: number) => weather.release(blendS),
      /** Holds the surfaces' wetness (null: follow the weather). */
      wetness: (value: number | null) => weather.pinWetness(value),
    }),
    exposeDebugState('weather', () => ({
      target: weather.target,
      progress: weather.progress,
      overridden: weather.overridden,
      scheduled: weather.scheduled,
      hhmm: formatHhmm(time.clock.minutes),
      wetness: weather.wetness,
      pinnedWetness: weather.pinnedWetness,
      values: { ...weather.values },
    })),
    registerDebugFolder('Weather', {
      state: {
        kind: 'select',
        options: [...WEATHER_IDS],
        get: () => weather.target,
        set: (id) => weather.override(id as WeatherId, debugBlendS),
      },
      blendS: {
        kind: 'number',
        min: 0,
        max: 300,
        step: 5,
        get: () => debugBlendS,
        set: (v) => {
          debugBlendS = v;
        },
      },
      wetness: {
        kind: 'number',
        min: 0,
        max: 1,
        step: 0.05,
        get: () => weather.pinnedWetness ?? weather.wetness,
        set: (v) => weather.pinWetness(v),
      },
      followSchedule: {
        kind: 'button',
        run: () => {
          weather.pinWetness(null);
          weather.release(debugBlendS);
        },
      },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
