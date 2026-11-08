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

/** A new game's inventory: the jhola's empty slots, the torch and the radio in hand. */
export function startInventory(): Inventory {
  let inv = emptyInventory(INVENTORY_TUNING.slots);
  for (const { item, count } of INVENTORY_TUNING.start) inv = addItem(inv, item, count).inv;
  return inv;
}

/** Created once by the app (the jhola lives outside the game's React tree) and passed down. */
export function createInventoryStore(): InventoryStore {
  return createStore<Inventory>()(startInventory);
}
