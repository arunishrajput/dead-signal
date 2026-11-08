import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * Bhola's map as the UI draws it (P11.8, GDD §11): the places found (POI ids, in order), the one
 * the player stands near (null: lost in between), and where the player is only then (whole
 * metres, yaw in 5° steps; no arrow anywhere else). Published at ≤ 4 Hz on change.
 */
export type MapView = {
  readonly discovered: readonly string[];
  readonly here: string | null;
  readonly player: { readonly x: number; readonly z: number; readonly yawDeg: number } | null;
};

export type MapStore = StoreApi<MapView>;

export function createMapStore(): MapStore {
  return createStore<MapView>()(() => ({ discovered: [], here: null, player: null }));
}

/**
 * The wristwatch (P11.8, GDD §11: raise it with T): raised or not, the game's minute of the day,
 * and whether the clock stands at a hold (the 23:55 broadcast hold: the hands stop there).
 */
export type WatchView = {
  readonly raised: boolean;
  readonly minuteOfDay: number;
  readonly held: boolean;
};

export type WatchStore = StoreApi<WatchView>;

export function createWatchStore(): WatchStore {
  return createStore<WatchView>()(() => ({ raised: false, minuteOfDay: 0, held: false }));
}
