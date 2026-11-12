import type { DirectorTuning } from '@content/tuning/director';

/**
 * The player's deaths by wall-clock time (P14.2, GDD §9 "Adaptive"): the mercy counts deaths in
 * real minutes, and a death's retry remounts the scene and reloads a save from before it, so the
 * log lives outside the game session (and isn't saved).
 */
export type DeathLog = {
  record(nowMs: number): void;
  /** Deaths within the last `windowS`. */
  count(nowMs: number, windowS: number): number;
  /**
   * Is mercy on: did `mercy.deaths` deaths fall within `mercy.windowS` of each other, the last of
   * them within `mercy.durationS` of now?
   */
  mercy(nowMs: number, t: DirectorTuning['mercy']): boolean;
  clear(): void;
};

export function createDeathLog(): DeathLog {
  const times: number[] = [];
  return {
    record(nowMs) {
      times.push(nowMs);
      if (times.length > 32) times.shift();
    },
    count(nowMs, windowS) {
      let n = 0;
      for (const at of times) if (nowMs - at <= windowS * 1000) n++;
      return n;
    },
    mercy(nowMs, t) {
      for (let i = times.length - 1; i >= t.deaths - 1; i--) {
        const last = times[i] ?? 0;
        if (nowMs - last > t.durationS * 1000) return false;
        const first = times[i - t.deaths + 1] ?? Number.NEGATIVE_INFINITY;
        if (last - first <= t.windowS * 1000) return true;
      }
      return false;
    },
    clear() {
      times.length = 0;
    },
  };
}

/** The app's one log: it outlives game sessions (a retry), not the page. */
export const SESSION_DEATHS = createDeathLog();
