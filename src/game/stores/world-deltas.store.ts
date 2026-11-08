import type { GameEventBus } from '@game/events';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * How the player changed the world (P11.10, ARCHITECTURE §17's world deltas): doors unlocked,
 * pickups taken, containers emptied (EntityIds, in order). Recorded from events; read when a POI
 * builds (a taken pickup isn't placed again, an unlocked door starts unlocked); P12's SaveSlice
 * persists it.
 */
export type WorldDeltas = {
  readonly unlocked: readonly string[];
  readonly taken: readonly string[];
  readonly emptied: readonly string[];
};

export type WorldDeltasStore = StoreApi<WorldDeltas>;

export function createWorldDeltasStore(): WorldDeltasStore {
  return createStore<WorldDeltas>()(() => ({ unlocked: [], taken: [], emptied: [] }));
}

const append = (list: readonly string[], id: string): readonly string[] =>
  list.includes(id) ? list : [...list, id];

/** Records the deltas from the game's events; returns the unsubscriber. */
export function recordWorldDeltas(events: GameEventBus, store: WorldDeltasStore): () => void {
  const offs = [
    events.on('door:unlocked', (e) =>
      store.setState({ unlocked: append(store.getState().unlocked, e.id) }),
    ),
    events.on('pickup:taken', (e) =>
      store.setState({ taken: append(store.getState().taken, e.entityId) }),
    ),
    events.on('container:emptied', (e) =>
      store.setState({ emptied: append(store.getState().emptied, e.id) }),
    ),
  ];
  return () => {
    for (const off of offs) off();
  };
}
