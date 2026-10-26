import type { WeatherId, WeatherSchedule } from '@content/schemas/weather.schema';
import {
  BLENDED_PARAMS,
  WEATHER_IDS,
  WeatherScheduleSchema,
  WeatherTuningSchema,
} from '@content/schemas/weather.schema';
import { TIME_TUNING } from '@content/tuning/time';
import { WEATHER_TUNING } from '@content/tuning/weather';
import { WEATHER_SCHEDULE } from '@content/world/weather';
import { parseHhmm } from '@engine/core/clock';
import type { GameEvents } from '@game/events';
import { createGameEvents } from '@game/events';
import { describe, expect, it } from 'vitest';
import { createGameTime, nightOf, nightTime } from './time';
import type { WeatherValues } from './weather';
import {
  blendParams,
  chaseWetness,
  compileSchedule,
  copyParams,
  createWeather,
  parseWeatherId,
  scheduledAt,
  windowProgress,
} from './weather';

const S = WEATHER_TUNING.states;
const W = WEATHER_TUNING.windows;
const values = (): WeatherValues => copyParams(S.clear, {} as WeatherValues);

function setup(options: { night?: number; hhmm?: string; pinned?: WeatherId } = {}) {
  const events = createGameEvents();
  const time = createGameTime({ events });
  time.set(nightTime(options.night ?? 1, parseHhmm(options.hhmm ?? '18:30')));
  const changes: GameEvents['weather:changed'][] = [];
  events.on('weather:changed', (e) => changes.push(e));
  const weather = createWeather({ events, time, pinned: options.pinned });
  return { events, time, weather, changes };
}

describe('weather content', () => {
  it('validates against its schemas', () => {
    expect(WeatherTuningSchema.safeParse(WEATHER_TUNING).success).toBe(true);
    expect(WeatherScheduleSchema.safeParse(WEATHER_SCHEDULE).success).toBe(true);
    expect(Object.keys(S).sort()).toEqual([...WEATHER_IDS].sort());
  });

  it('starts every night at dusk and runs forward through the night', () => {
    expect(WEATHER_SCHEDULE).toHaveLength(6);
    WEATHER_SCHEDULE.forEach((night, n) => {
      expect(parseHhmm(night[0]?.at ?? '')).toBe(TIME_TUNING.duskMin);
      const times = night.map((e) => nightTime(n, parseHhmm(e.at)));
      for (let i = 1; i < times.length; i++) {
        expect(times[i]).toBeGreaterThan(times[i - 1] as number);
        // Every change lands inside its night (dusk to dawn).
        expect(nightOf(times[i] as number)).toBe(n);
      }
    });
  });

  it('follows the GDD: a clear Night 3 for the gibbous moon, and a storm on Night 5', () => {
    const weathers = (n: number) => WEATHER_SCHEDULE[n]?.map((e) => e.weather);
    expect(weathers(3)).toContain('clear');
    expect(weathers(5)).toContain('storm');
    // Clear moonlit nights are rare: only Night 3 has one.
    for (const n of [0, 1, 2, 4, 5]) expect(weathers(n)).not.toContain('clear');
  });

  it('orders the states from fair to foul: more rain is never lighter or drier', () => {
    const foul: WeatherId[] = ['clear', 'overcast', 'drizzle', 'rain', 'storm'];
    for (let i = 1; i < foul.length; i++) {
      const a = S[foul[i - 1] as WeatherId];
      const b = S[foul[i] as WeatherId];
      expect(b.rain).toBeGreaterThanOrEqual(a.rain);
      expect(b.cloudCover).toBeGreaterThanOrEqual(a.cloudCover);
      expect(b.light).toBeLessThanOrEqual(a.light);
      expect(b.wetness).toBeGreaterThanOrEqual(a.wetness);
    }
    // A fog bank is the foggiest, near the ground above all, but brings no rain.
    for (const id of WEATHER_IDS) {
      if (id === 'fog-bank') continue;
      expect(S['fog-bank'].fogLayer).toBeGreaterThan(S[id].fogLayer);
      expect(S['fog-bank'].fogDensity).toBeGreaterThan(S[id].fogDensity);
    }
    expect(S['fog-bank'].rain).toBe(0);
  });
});

describe('windowProgress', () => {
  it('moves only inside its window, eased, and mirrors it for a falling value', () => {
    const w = [0.2, 0.6] as const;
    expect(windowProgress(0.1, w, true)).toBe(0);
    expect(windowProgress(0.2, w, true)).toBe(0);
    expect(windowProgress(0.4, w, true)).toBeCloseTo(0.5, 9);
    expect(windowProgress(0.6, w, true)).toBe(1);
    expect(windowProgress(0.9, w, true)).toBe(1);
    // Falling: the window is [0.4, 0.8].
    expect(windowProgress(0.4, w, false)).toBe(0);
    expect(windowProgress(0.6, w, false)).toBeCloseTo(0.5, 9);
    expect(windowProgress(0.8, w, false)).toBe(1);
    // Eased: slow at the ends.
    expect(windowProgress(0.25, w, true)).toBeLessThan(0.125);
  });
});

describe('blendParams', () => {
  it('runs from the start to the end state, every parameter monotonic', () => {
    const from = copyParams(S.clear, values());
    const out = values();
    expect(blendParams(from, S.storm, 0, W, out)).toEqual(copyParams(S.clear, values()));
    expect(blendParams(from, S.storm, 1, W, out)).toEqual(copyParams(S.storm, values()));
    const previous = copyParams(S.clear, values());
    for (let t = 0; t <= 1.0001; t += 0.01) {
      blendParams(from, S.storm, t, W, out);
      for (const k of BLENDED_PARAMS) {
        const rising = S.storm[k] >= S.clear[k];
        if (rising) expect(out[k]).toBeGreaterThanOrEqual(previous[k] - 1e-12);
        else expect(out[k]).toBeLessThanOrEqual(previous[k] + 1e-12);
        previous[k] = out[k];
      }
    }
  });

  it('gathers the clouds before the rain, and stops the rain before the clouds clear', () => {
    const share = (
      out: WeatherValues,
      from: WeatherValues,
      to: WeatherValues,
      k: 'rain' | 'cloudCover',
    ) => (out[k] - from[k]) / (to[k] - from[k]);
    const clear = copyParams(S.clear, values());
    const rain = copyParams(S.rain, values());
    const out = values();
    // Clouding over: a third of the way in, clouds have come further than the rain.
    blendParams(clear, S.rain, 0.4, W, out);
    expect(share(out, clear, rain, 'cloudCover')).toBeGreaterThan(0.3);
    expect(share(out, clear, rain, 'rain')).toBeLessThan(0.05);
    // Clearing: the rain has all but stopped while the clouds still hang on.
    blendParams(rain, S.clear, 0.6, W, out);
    expect(share(out, rain, clear, 'rain')).toBeGreaterThan(0.95);
    expect(share(out, rain, clear, 'cloudCover')).toBeLessThan(0.7);
  });
});

describe('chaseWetness', () => {
  it('soaks faster in harder rain, dries slowly, and never passes its target', () => {
    const t = WEATHER_TUNING;
    const drizzle = chaseWetness(0, 1, 0.25, 1, t);
    const downpour = chaseWetness(0, 1, 1, 1, t);
    expect(downpour).toBeGreaterThan(drizzle);
    expect(chaseWetness(0.5, 0.6, 1, 1000, t)).toBe(0.6);
    expect(chaseWetness(0.9, 0.2, 0, 1000, t)).toBe(0.2);
    const dried = 1 - chaseWetness(1, 0, 0, 1, t);
    expect(dried).toBeLessThan(downpour / 5);
    // A downpour soaks dry ground in about a minute; it takes several to dry.
    let w = 0;
    for (let s = 0; s < 60; s++) w = chaseWetness(w, 1, 1, 1, t);
    expect(w).toBeGreaterThan(0.9);
    for (let s = 0; s < 120; s++) w = chaseWetness(w, 0, 0, 1, t);
    expect(w).toBeGreaterThan(0.7);
  });
});

describe('scheduledAt', () => {
  const schedule = compileSchedule(WEATHER_SCHEDULE);
  const at = (night: number, hhmm: string) =>
    scheduledAt(schedule, nightTime(night, parseHhmm(hhmm)));

  it('finds the entry in force: the last at or before the time in its night', () => {
    expect(at(1, '18:30').index).toBe(0);
    expect(at(1, '19:29').index).toBe(0);
    expect(at(1, '19:30').index).toBe(1);
    expect(at(1, '23:59').index).toBe(3);
    expect(at(1, '03:00').index).toBe(4);
    // The skipped day keeps the night's last entry, up to the next dusk.
    expect(at(1, '12:00')).toMatchObject({ night: 1, index: 4 });
    expect(at(1, '18:29')).toMatchObject({ night: 1, index: 4 });
    expect(at(2, '18:30')).toMatchObject({ night: 2, index: 0 });
  });

  it('starts on the first entry before the first dusk and repeats the last night after it', () => {
    expect(scheduledAt(schedule, 60)).toMatchObject({ night: 0, index: 0 });
    expect(at(9, '23:00')).toMatchObject({ night: 9, index: 2 });
    expect(at(9, '23:00').key).not.toBe(at(5, '23:00').key);
  });
});

describe('createWeather', () => {
  it("starts settled in the schedule's state for the clock's time", () => {
    const { weather, changes } = setup({ night: 1, hhmm: '18:30' });
    expect(weather.target).toBe('overcast');
    expect(weather.progress).toBe(1);
    expect(weather.overridden).toBe(false);
    expect(weather.values).toEqual(copyParams(S.overcast, values()));
    expect(weather.wetness).toBe(S.overcast.wetness);
    expect(changes.at(-1)).toMatchObject({ to: 'overcast', blendS: 0, cause: 'load' });
  });

  it('follows the schedule as the clock runs: a blend over the entry’s seconds', () => {
    const { time, weather, changes } = setup({ night: 1, hhmm: '19:29' });
    expect(weather.target).toBe('overcast');
    // One game minute (2 real seconds at 30×) crosses 19:30: drizzle over 90 s.
    time.tick(2);
    weather.tick(1 / 60);
    expect(weather.target).toBe('drizzle');
    expect(changes.at(-1)).toEqual({
      from: 'overcast',
      to: 'drizzle',
      blendS: 90,
      cause: 'schedule',
    });
    for (let s = 0; s < 45; s++) weather.tick(1);
    expect(weather.progress).toBeGreaterThan(0.45);
    expect(weather.progress).toBeLessThan(0.55);
    for (let s = 0; s < 46; s++) weather.tick(1);
    expect(weather.progress).toBe(1);
    expect(weather.values).toEqual(copyParams(S.drizzle, values()));
  });

  it('keeps blending through the 23:55 hold (real seconds, not game time)', () => {
    const { time, weather } = setup({ night: 1, hhmm: '23:29' });
    time.tick(2); // 23:30: back to drizzle over 90 s
    weather.tick(0);
    expect(weather.target).toBe('drizzle');
    for (let s = 0; s < 60; s++) time.tick(1); // reaches the 23:55 hold and stops there
    expect(time.clock.holding).toBe('broadcast');
    for (let s = 0; s < 100; s++) weather.tick(1);
    expect(weather.progress).toBe(1);
  });

  it('blends on smoothly when a change is interrupted halfway', () => {
    const { weather } = setup({ night: 1, hhmm: '18:30' });
    weather.override('storm', 60);
    for (let i = 0; i < 30 * 60; i++) weather.tick(1 / 60);
    const before = { ...weather.values };
    weather.override('clear', 60);
    weather.tick(1 / 60);
    for (const k of BLENDED_PARAMS) {
      const span = Math.abs(S.storm[k] - S.clear[k]) || 1;
      expect(Math.abs(weather.values[k] - before[k]) / span).toBeLessThan(0.01);
    }
    for (let i = 0; i < 61 * 60; i++) weather.tick(1 / 60);
    expect(weather.values).toEqual(copyParams(S.clear, values()));
  });

  it('holds what the Director chose until released, then goes back to the schedule', () => {
    const { time, weather, changes } = setup({ night: 1, hhmm: '19:29' });
    weather.override('fog-bank', 0);
    expect(weather.overridden).toBe(true);
    expect(weather.values).toEqual(copyParams(S['fog-bank'], values()));
    expect(weather.wetness).toBe(S['fog-bank'].wetness);
    expect(changes.at(-1)?.cause).toBe('director');
    time.tick(2); // the schedule's 19:30 drizzle comes and goes unheeded
    weather.tick(1);
    expect(weather.target).toBe('fog-bank');
    expect(weather.scheduled).toBe('drizzle');
    weather.release(0);
    expect(weather.overridden).toBe(false);
    expect(weather.target).toBe('drizzle');
    expect(weather.values).toEqual(copyParams(S.drizzle, values()));
  });

  it('snaps to the schedule when the clock jumps, unless the Director holds it', () => {
    const { time, weather } = setup({ night: 1, hhmm: '18:30' });
    time.set(nightTime(5, parseHhmm('22:00')));
    weather.jumped();
    expect(weather.target).toBe('storm');
    expect(weather.progress).toBe(1);
    expect(weather.wetness).toBe(1);
    weather.override('clear', 0);
    time.set(nightTime(2, parseHhmm('19:00')));
    weather.jumped();
    expect(weather.target).toBe('clear');
  });

  it('holds `?weather=` from the start', () => {
    const { weather } = setup({ night: 1, pinned: 'storm' });
    expect(weather.overridden).toBe(true);
    expect(weather.target).toBe('storm');
    expect(weather.values).toEqual(copyParams(S.storm, values()));
    expect(parseWeatherId('fog-bank')).toBe('fog-bank');
    expect(parseWeatherId('snow')).toBeNull();
    expect(parseWeatherId(undefined)).toBeNull();
  });

  it('writes its uniforms, and debug can pin the wetness', () => {
    const { weather } = setup({ night: 5, hhmm: '22:00' });
    weather.tick(1 / 60);
    expect(weather.uniforms.rain.value).toBe(S.storm.rain);
    expect(weather.uniforms.fogDensity.value).toBe(S.storm.fogDensity);
    expect(weather.uniforms.wetness.value).toBe(weather.wetness);
    weather.pinWetness(0.2);
    weather.tick(1);
    expect(weather.uniforms.wetness.value).toBe(0.2);
    weather.pinWetness(null);
    expect(weather.uniforms.wetness.value).toBe(weather.wetness);
  });

  it('saves and loads its state, the override and the wetness', () => {
    const a = setup({ night: 1, hhmm: '18:30' });
    a.weather.override('rain', 0);
    for (let s = 0; s < 10; s++) a.weather.tick(1);
    const saved = a.weather.saveSlice.serialize();
    expect(a.weather.saveSlice.schema.safeParse(saved).success).toBe(true);
    const b = setup({ night: 1, hhmm: '18:30' });
    b.weather.saveSlice.deserialize(saved);
    expect(b.weather.target).toBe('rain');
    expect(b.weather.overridden).toBe(true);
    expect(b.weather.wetness).toBe(saved.wetness);
    // Not overridden: the schedule's state for the loaded time.
    const c = setup({ night: 5, hhmm: '22:00' });
    c.weather.saveSlice.deserialize({ weather: 'storm', overridden: false, wetness: 0.4 });
    expect(c.weather.target).toBe('storm');
    expect(c.weather.overridden).toBe(false);
    expect(c.weather.wetness).toBe(0.4);
  });

  it('runs any schedule it is given', () => {
    const schedule: WeatherSchedule = [[{ at: '18:30', weather: 'rain' }]];
    const events = createGameEvents();
    const time = createGameTime({ events, startHhmm: '20:00' });
    const weather = createWeather({ events, time, schedule });
    expect(weather.target).toBe('rain');
  });
});
