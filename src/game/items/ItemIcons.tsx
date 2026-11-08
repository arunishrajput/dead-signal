import type { ItemIconsStore } from '@game/stores/item-icons.store';

export type ItemIconsProps = {
  /** Where each item's picture goes. */
  readonly store: ItemIconsStore;
};

/**
 * Renders every item's model to a small picture for the jhola (P11.4; inside the Canvas and the
 * asset provider). Stub until P11.4's brief.
 */
export function ItemIcons(_props: ItemIconsProps): null {
  return null;
}
