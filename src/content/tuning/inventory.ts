import type { ItemId } from '../schemas/item.schema';

/** The jhola (GDD §7.10) and what a new game starts with. */
export const INVENTORY_TUNING = {
  /** The shoulder bag's slots for tools and consumables. */
  slots: 8,
  /** In hand at the start: the torch and the radio. */
  start: [
    { item: 'item:torch', count: 1 },
    { item: 'item:radio', count: 1 },
  ] satisfies readonly { item: ItemId; count: number }[],
  /** The story's start (P16.1, the Prologue): his own torch only; Bhola gives him the radio. */
  storyStart: [{ item: 'item:torch', count: 1 }] satisfies readonly {
    item: ItemId;
    count: number;
  }[],
} as const;
