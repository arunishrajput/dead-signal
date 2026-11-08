import type { ItemId } from '../schemas/item.schema';

/** The jhola (GDD §7.10) and what a new game starts with (the Prologue's own gifts come in P16). */
export const INVENTORY_TUNING = {
  /** The shoulder bag's slots for tools and consumables. */
  slots: 8,
  /** In hand at the start: the torch and the radio. */
  start: [
    { item: 'item:torch', count: 1 },
    { item: 'item:radio', count: 1 },
  ] satisfies readonly { item: ItemId; count: number }[],
} as const;
