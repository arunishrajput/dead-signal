/**
 * A game clock (ARCHITECTURE §6 `time` phase, P6.1): game time in minutes since day 0, 00:00,
 * advanced by real time × a time scale. **Holds** stop it at a time of day until released (the
 * 23:55 hold: the clock waits there for the night's broadcast); **locks** freeze it outright
 * (cutscenes, a memory sequence). Game-agnostic: the game names the holds and turns crossings of
 * hours and marks into events. Allocation-free per frame.
 */

export const MINUTES_PER_DAY = 1440;

export type ClockOptions = {
  /** Game seconds per real second (GDD §6.3: 1 game hour = 2 real minutes = 30). */
  readonly timeScale: number;
  /** Start time, minutes since day 0, 00:00 (default 0). */
  readonly minutes?: number;
};

export type HoldInfo = {
  readonly id: string;
  /** The time of day it stops at, minutes after midnight. */
  readonly minuteOfDay: number;
  /** A daily hold arms itself for the next day when released; a one-off one goes away. */
  readonly daily: boolean;
  /** The occurrence it is armed for, minutes since day 0. */
  readonly at: number;
};

export type Clock = {
  /** Game time, minutes since day 0, 00:00. */
  readonly minutes: number;
  /** Whole days since day 0. */
  readonly day: number;
  /** Minutes after this day's midnight, in [0, 1440). */
  readonly minuteOfDay: number;
  /** Game seconds per real second; 0 stops the clock without a lock. */
  timeScale: number;
  /** The id of the hold the clock is standing at, or null. */
  readonly holding: string | null;
  /** True while any lock is held. */
  readonly locked: boolean;
  /** Advances by `realDtS` real seconds, stopping at the first armed hold on the way. */
  advance(realDtS: number): void;
  /** Jumps to `minutes` (no hold stops a jump). Every hold re-arms for its next occurrence at or after it. */
  set(minutes: number): void;
  /**
   * Stops the clock at the next `minuteOfDay` at or after now (now included: a hold at the current
   * time holds at once). Re-adding an id replaces it.
   */
  hold(id: string, minuteOfDay: number, options?: { readonly daily?: boolean }): void;
  /** Lets the clock run on past a hold. A daily hold re-arms for the following day. No-op if unknown. */
  release(id: string): void;
  holds(): readonly HoldInfo[];
  /** Freezes the clock until every lock id is unlocked (a set: locking an id twice needs one unlock). */
  lock(id: string): void;
  unlock(id: string): void;
  locks(): readonly string[];
};

/** Minutes after midnight of a time `minutes` since day 0, in [0, 1440). */
export function minuteOfDay(minutes: number): number {
  const m = minutes % MINUTES_PER_DAY;
  return m < 0 ? m + MINUTES_PER_DAY : m;
}

/** The day a time falls on (day 0 starts at 0). */
export function dayOf(minutes: number): number {
  return Math.floor(minutes / MINUTES_PER_DAY);
}

/**
 * The first time at or after `from` (strictly after with `inclusive: false`) whose time of day is
 * `mark`, minutes since day 0.
 */
export function nextOccurrence(from: number, mark: number, inclusive = true): number {
  const base = dayOf(from) * MINUTES_PER_DAY + minuteOfDay(mark);
  if (base > from || (inclusive && base === from)) return base;
  return base + MINUTES_PER_DAY;
}

/**
 * How many times the time of day `mark` lies in the interval (from, to] (0 when `to <= from`), and
 * the last of them. Feed it the clock's time before and after an advance to find crossings.
 */
export function lastCrossing(from: number, to: number, mark: number): number | null {
  if (to <= from) return null;
  const first = nextOccurrence(from, mark, false);
  if (first > to) return null;
  return first + Math.floor((to - first) / MINUTES_PER_DAY) * MINUTES_PER_DAY;
}

/** `HH:MM` (24 h) → minutes after midnight; throws on anything else. */
export function parseHhmm(hhmm: string): number {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(hhmm);
  if (!match) throw new Error(`not an HH:MM time: ${hhmm}`);
  return Number(match[1]) * 60 + Number(match[2]);
}

/**
 * Minutes (since day 0 or after midnight) → the time of day as `HH:MM`, rounded down (with a hair
 * of slack: thousands of frame steps sum to 20:29:59.9999 rather than 20:30).
 */
export function formatHhmm(minutes: number): string {
  const m = Math.floor(minuteOfDay(minutes + 1e-6));
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

type Hold = { id: string; minuteOfDay: number; daily: boolean; at: number };

export function createClock(options: ClockOptions): Clock {
  let minutes = options.minutes ?? 0;
  let holding: string | null = null;
  const holds: Hold[] = [];
  const locks = new Set<string>();

  const armAll = (inclusive: boolean): void => {
    for (const h of holds) h.at = nextOccurrence(minutes, h.minuteOfDay, inclusive);
  };
  // The armed hold due soonest at or after now, within `until`.
  const firstDue = (until: number): Hold | null => {
    let found: Hold | null = null;
    for (const h of holds) {
      if (h.at >= minutes && h.at <= until && (found === null || h.at < found.at)) found = h;
    }
    return found;
  };
  const refreshHolding = (): void => {
    holding = firstDue(minutes)?.id ?? null;
  };

  return {
    get minutes() {
      return minutes;
    },
    get day() {
      return dayOf(minutes);
    },
    get minuteOfDay() {
      return minuteOfDay(minutes);
    },
    timeScale: options.timeScale,
    get holding() {
      return holding;
    },
    get locked() {
      return locks.size > 0;
    },
    advance(realDtS) {
      if (locks.size > 0 || holding !== null || realDtS <= 0) return;
      const target = minutes + (realDtS * this.timeScale) / 60;
      const due = firstDue(target);
      if (due) {
        minutes = due.at;
        holding = due.id;
      } else {
        minutes = target;
      }
    },
    set(next) {
      minutes = next;
      armAll(true);
      refreshHolding();
    },
    hold(id, mark, opts) {
      const index = holds.findIndex((h) => h.id === id);
      if (index >= 0) holds.splice(index, 1);
      const m = minuteOfDay(mark);
      holds.push({
        id,
        minuteOfDay: m,
        daily: opts?.daily ?? false,
        at: nextOccurrence(minutes, m),
      });
      refreshHolding();
    },
    release(id) {
      const index = holds.findIndex((h) => h.id === id);
      if (index < 0) return;
      const h = holds[index] as Hold;
      if (h.daily) h.at = nextOccurrence(minutes, h.minuteOfDay, false);
      else holds.splice(index, 1);
      refreshHolding();
    },
    holds: () => holds.map((h) => ({ ...h })),
    lock(id) {
      locks.add(id);
    },
    unlock(id) {
      locks.delete(id);
    },
    locks: () => [...locks],
  };
}
