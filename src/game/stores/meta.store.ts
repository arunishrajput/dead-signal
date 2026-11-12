import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * The meta scares, armed (P14.3, GDD §9.1 "Meta (very rare)"): the next time the pause menu
 * opens its dial drifts to `dialKhz`; the next time a slot list shows, a slot's name flickers to
 * `slotText`. The UI shows each once and clears it.
 */
export type MetaScares = {
  readonly dialKhz: number | null;
  readonly slotText: string | null;
};

export type MetaStore = StoreApi<MetaScares>;

export const INITIAL_META: MetaScares = { dialKhz: null, slotText: null };

export function createMetaStore(): MetaStore {
  return createStore<MetaScares>()(() => INITIAL_META);
}
