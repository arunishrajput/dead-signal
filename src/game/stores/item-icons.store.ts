import type { ItemId } from '@content/schemas/item.schema';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * The items' rendered pictures (P11.4): an image URL per item, written once each by the game's
 * icon renderer (`game/items/ItemIcons.tsx`), read by the jhola. Missing: not rendered yet.
 */
export type ItemIconsStore = StoreApi<Readonly<Partial<Record<ItemId, string>>>>;

export function createItemIconsStore(): ItemIconsStore {
  return createStore<Readonly<Partial<Record<ItemId, string>>>>()(() => ({}));
}
