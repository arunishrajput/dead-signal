import type { GameEventBus } from '@game/events';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

export type FlagValue = boolean | number | string;

/**
 * The story's flags (`flag:<area>.<name>`, CONVENTIONS §1): game/meta state P15's narrative reads
 * and P12's SaveSlice persists. The first writer is the examine view (P11.5: a hidden detail).
 */
export type FlagsStore = StoreApi<Readonly<Record<string, FlagValue>>>;

export function createFlagsStore(): FlagsStore {
  return createStore<Readonly<Record<string, FlagValue>>>()(() => ({}));
}

/** Sets a flag; announces `flag:set` when its value changed. */
export function setFlag(
  store: FlagsStore,
  events: GameEventBus,
  key: string,
  value: FlagValue = true,
): void {
  if (store.getState()[key] === value) return;
  store.setState({ [key]: value });
  events.emit('flag:set', { key, value });
}
