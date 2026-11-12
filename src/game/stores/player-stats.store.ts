import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * The player's stats as the UI sees them (ARCHITECTURE §7): coarse values (whole percents), so
 * that only visible changes reach React. Published by the `player.stats` system at ≤10 Hz with
 * change detection. Fear has no number on screen (P14.1: the heartbeat and the screen show it).
 */
export type PlayerStats = {
  readonly staminaPct: number;
  readonly exhausted: boolean;
  readonly batteryPct: number;
  readonly torchOn: boolean;
  /** On but dimmed or dropping out (a low cell). */
  readonly torchFlickering: boolean;
};

export type PlayerStatsStore = StoreApi<PlayerStats>;

export const INITIAL_PLAYER_STATS: PlayerStats = {
  staminaPct: 100,
  exhausted: false,
  batteryPct: 100,
  torchOn: false,
  torchFlickering: false,
};

/** Created once by the app (the HUD lives outside the game's React tree) and passed down. */
export function createPlayerStatsStore(): PlayerStatsStore {
  return createStore<PlayerStats>()(() => INITIAL_PLAYER_STATS);
}

/** The raw values a sample is taken from. */
export type StatsSource = {
  readonly stamina: number;
  readonly staminaMax: number;
  readonly exhausted: boolean;
  /** 0 to 1. */
  readonly charge: number;
  readonly torchOn: boolean;
  /** Beam brightness 0 to 1. */
  readonly beamLevel: number;
};

/** The next stats, or null when nothing the UI shows has changed (no publish, no re-render). */
export function sampleStats(prev: PlayerStats, source: StatsSource): PlayerStats | null {
  const next: PlayerStats = {
    staminaPct: Math.round((source.stamina / source.staminaMax) * 100),
    exhausted: source.exhausted,
    batteryPct: Math.round(source.charge * 100),
    torchOn: source.torchOn,
    torchFlickering: source.torchOn && source.beamLevel > 0 && source.beamLevel < 1,
  };
  const same =
    next.staminaPct === prev.staminaPct &&
    next.exhausted === prev.exhausted &&
    next.batteryPct === prev.batteryPct &&
    next.torchOn === prev.torchOn &&
    next.torchFlickering === prev.torchFlickering;
  return same ? null : next;
}
