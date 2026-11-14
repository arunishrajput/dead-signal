import type { ObjectiveStates } from '@game/narrative/objectives';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * Vikram's diary (P15.1): the objectives that aren't locked, in the order they opened, and the
 * notes jotted. Game/meta state the narrative system writes on change and the narrative slice
 * saves; tales are the inventory's register.
 */
export type JournalState = {
  readonly objectives: ObjectiveStates;
  /** Objective ids in the order they opened (the diary lists the newest first). */
  readonly opened: readonly string[];
  readonly notes: readonly string[];
};

export type JournalStore = StoreApi<JournalState>;

export const INITIAL_JOURNAL: JournalState = { objectives: {}, opened: [], notes: [] };

export function createJournalStore(): JournalStore {
  return createStore<JournalState>()(() => INITIAL_JOURNAL);
}
