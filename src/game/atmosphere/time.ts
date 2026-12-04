import { TIME_TUNING } from '@content/tuning/time';
import type { Clock } from '@engine/core/clock';
import {
  createClock,
  dayOf,
  formatHhmm,
  lastCrossing,
  MINUTES_PER_DAY,
  minuteOfDay,
  parseHhmm,
} from '@engine/core/clock';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import type { SaveSlice } from '@engine/save/types';
import type { GameEventBus } from '@game/events';
import { z } from 'zod';

/** The id of the nightly 23:55 hold; the broadcast trigger releases it (P15). */
export const BROADCAST_HOLD = 'broadcast';

const ClockSaveSchema = z.object({ minutes: z.number().finite() });
export type ClockSave = z.output<typeof ClockSaveSchema>;

/** The game's time of day (GDD §4, §6.3) over the engine clock. */
export type GameTime = {
  readonly clock: Clock;
  /** The night in progress, or the last one during the day: 0 = the Prologue's. Changes at dusk. */
  readonly night: number;
  /** Between dusk and dawn. */
  readonly isNight: boolean;
  /** Jumps to `minutes` since day 0 and emits `time:set`. */
  set(minutes: number): void;
  /** Jumps to a time of day (minutes after midnight) on the current game day. */
  setTimeOfDay(minuteOfDay: number): void;
  /** Advances the clock by real seconds and emits the events for what it passed. */
  tick(realDtS: number): void;
  readonly saveSlice: SaveSlice<ClockSave>;
};

/** The night whose dusk was the last one at or before `minutes` (0 = day 0's dusk). */
export function nightOf(minutes: number): number {
  return Math.floor((minutes - TIME_TUNING.duskMin) / MINUTES_PER_DAY);
}

/** Minutes since day 0 for night `night` at a time of day (its evening, or the morning after). */
export function nightTime(night: number, minuteOfDayValue: number): number {
  const day = minuteOfDayValue >= TIME_TUNING.duskMin ? night : night + 1;
  return day * MINUTES_PER_DAY + minuteOfDayValue;
}

export function isNightAt(minutes: number): boolean {
  const m = minuteOfDay(minutes);
  return m >= TIME_TUNING.duskMin || m < TIME_TUNING.dawnMin;
}

export type GameTimeOptions = {
  readonly events: GameEventBus;
  /** `?time=`: the start time of day, `HH:MM` (default: the tuning's start). */
  readonly startHhmm?: string | undefined;
};

export function createGameTime({ events, startHhmm }: GameTimeOptions): GameTime {
  const { start } = TIME_TUNING;
  // A new game starts the story (day 0, the Prologue); `?time=` is a debug start on Night 1.
  const day = startHhmm === undefined ? start.day : TIME_TUNING.debugStartDay;
  const startOfDay = startHhmm === undefined ? start.minuteOfDay : parseHhmm(startHhmm);
  const clock = createClock({
    timeScale: TIME_TUNING.timeScale,
    minutes: day * MINUTES_PER_DAY + startOfDay,
  });
  clock.hold(BROADCAST_HOLD, TIME_TUNING.broadcastHoldMin, { daily: true });

  const set = (minutes: number): void => {
    clock.set(minutes);
    events.emit('time:set', { minutes, day: dayOf(minutes), night: nightOf(minutes) });
    const held = clock.holding;
    if (held !== null) events.emit('time:held', { id: held, minuteOfDay: clock.minuteOfDay });
  };

  return {
    clock,
    get night() {
      return nightOf(clock.minutes);
    },
    get isNight() {
      return isNightAt(clock.minutes);
    },
    set,
    // At night, within that night: a story's 23:40 after midnight is the same night's evening,
    // not the next day's (P18.6: Night 4's memory jumped into Night 5). By day, that day.
    setTimeOfDay: (m) =>
      set(
        isNightAt(clock.minutes)
          ? nightTime(nightOf(clock.minutes), minuteOfDay(m))
          : clock.day * MINUTES_PER_DAY + minuteOfDay(m),
      ),
    tick(realDtS) {
      const before = clock.minutes;
      const wasHolding = clock.holding;
      clock.advance(realDtS);
      const after = clock.minutes;
      if (after > before) {
        // Whole hours in (before, after]; then the marks, in the same window.
        for (let h = Math.floor(before / 60) + 1; h <= Math.floor(after / 60); h++) {
          events.emit('time:hour', { hour: h % 24, day: Math.floor(h / 24) });
        }
        const dusk = lastCrossing(before, after, TIME_TUNING.duskMin);
        if (dusk !== null) events.emit('time:dusk', { night: nightOf(dusk) });
        const dawn = lastCrossing(before, after, TIME_TUNING.dawnMin);
        if (dawn !== null) events.emit('time:dawn', { night: nightOf(dawn) });
        const midnight = lastCrossing(before, after, 0);
        if (midnight !== null) {
          events.emit('time:midnight', { day: dayOf(midnight), night: nightOf(midnight) });
        }
      }
      const held = clock.holding;
      if (held !== null && held !== wasHolding) {
        events.emit('time:held', { id: held, minuteOfDay: clock.minuteOfDay });
      }
    },
    saveSlice: {
      key: 'clock',
      version: 1,
      schema: ClockSaveSchema,
      serialize: () => ({ minutes: clock.minutes }),
      deserialize: (data) => set(data.minutes),
    },
  };
}

/**
 * Runs the clock in the `time` phase (it stops while the game is paused) and adds its debug hooks:
 * `__DS__.setTime('HH:MM')`, `__DS__.time.*`, `__DS__.state().time` and the Time panel folder.
 * Returns the unregister function.
 */
export function registerGameTime(scheduler: Scheduler, time: GameTime): () => void {
  const { clock } = time;
  const removers = [
    scheduler.register({
      id: 'time.clock',
      phase: 'time',
      enabled: true,
      update: (_ctx, dt) => time.tick(dt),
    }),
    exposeDebug('setTime', (hhmm: string) => time.setTimeOfDay(parseHhmm(hhmm))),
    exposeDebug('time', {
      /** The night's evening (or the morning after, before dusk) at `hhmm`. */
      night: (n: number, hhmm?: string) =>
        time.set(nightTime(n, hhmm === undefined ? clock.minuteOfDay : parseHhmm(hhmm))),
      set: (target: { readonly day?: number; readonly hhmm?: string }) =>
        time.set(
          (target.day ?? clock.day) * MINUTES_PER_DAY +
            (target.hhmm === undefined ? clock.minuteOfDay : parseHhmm(target.hhmm)),
        ),
      scale: (gameSecondsPerSecond: number) => {
        clock.timeScale = gameSecondsPerSecond;
      },
      hold: (id: string, hhmm: string, daily = false) => clock.hold(id, parseHhmm(hhmm), { daily }),
      release: (id: string) => clock.release(id),
      lock: (id: string) => clock.lock(id),
      unlock: (id: string) => clock.unlock(id),
    }),
    exposeDebugState('time', () => ({
      hhmm: formatHhmm(clock.minutes),
      minutes: clock.minutes,
      day: clock.day,
      night: time.night,
      isNight: time.isNight,
      scale: clock.timeScale,
      holding: clock.holding,
      locked: clock.locked,
      holds: clock.holds(),
    })),
    registerDebugFolder('Time', {
      hour: {
        kind: 'number',
        min: 0,
        max: 23.99,
        step: 0.05,
        get: () => clock.minuteOfDay / 60,
        set: (h) => time.setTimeOfDay(h * 60),
      },
      scale: {
        kind: 'select',
        options: TIME_TUNING.debugScales.map(String),
        get: () => String(clock.timeScale),
        set: (v) => {
          clock.timeScale = Number(v);
        },
      },
      // Which night (its moon phase): keeps the time of day.
      night: {
        kind: 'number',
        min: 0,
        max: 5,
        step: 1,
        get: () => time.night,
        set: (n) => time.set(nightTime(n, clock.minuteOfDay)),
      },
      releaseHold: { kind: 'button', run: () => clock.release(BROADCAST_HOLD) },
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
