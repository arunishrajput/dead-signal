import { INVENTORY_TUNING } from '@content/tuning/inventory';
import type { Inventory } from '@game/items/inventory';
import { addItem, emptyInventory } from '@game/items/inventory';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * What the player carries (ARCHITECTURE §7, §14): game/meta state, changed only through the
 * inventory service (`game/items/inventory-service.ts`), read by the UI; P12's SaveSlice persists
 * it.
 */
export type InventoryStore = StoreApi<Inventory>;

/**
 * A new game's inventory: the jhola's empty slots, the torch and the radio in hand; the story's
 * start (the Prologue, P16.1) has the torch only.
 */
export function startInventory(story = false): Inventory {
  let inv = emptyInventory(INVENTORY_TUNING.slots);
  const start = story ? INVENTORY_TUNING.storyStart : INVENTORY_TUNING.start;
  for (const { item, count } of start) inv = addItem(inv, item, count).inv;
  return inv;
}

/** Created once by the app (the jhola lives outside the game's React tree) and passed down. */
export function createInventoryStore(): InventoryStore {
  return createStore<Inventory>()(() => startInventory());
}
