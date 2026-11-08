import type { InventoryService } from '@game/items/inventory-service';
import type { InteractionStore } from './interaction.store';
import { createInteractionStore } from './interaction.store';
import type { InventoryStore } from './inventory.store';
import { createInventoryStore } from './inventory.store';
import type { ItemIconsStore } from './item-icons.store';
import { createItemIconsStore } from './item-icons.store';
import type { OverlayStore } from './overlay.store';
import { createOverlayStore } from './overlay.store';

/**
 * The game's services the UI may call while a game is mounted (null otherwise). The game sets
 * them on mount and clears them on unmount; the UI reads them at call time, never caches them.
 */
export type PlayPorts = {
  /** The jhola's use and combine (P11.3–P11.4). */
  inventory: InventoryService | null;
};

/**
 * What play publishes for the UI outside the game's React tree (ARCHITECTURE §7): one bundle,
 * created once by the app and passed down, so each new feed doesn't thread a prop of its own
 * through the shell.
 */
export type PlayStores = {
  /** The interaction prompt (P11.1). */
  readonly interaction: InteractionStore;
  /** What the player carries (P11.3). */
  readonly inventory: InventoryStore;
  /** The overlay over play: the jhola, examine, a document, the map (P11.3b). */
  readonly overlay: OverlayStore;
  /** The items' rendered pictures for the jhola (P11.4). */
  readonly icons: ItemIconsStore;
  readonly ports: PlayPorts;
};

export function createPlayStores(): PlayStores {
  return {
    interaction: createInteractionStore(),
    inventory: createInventoryStore(),
    overlay: createOverlayStore(),
    icons: createItemIconsStore(),
    ports: { inventory: null },
  };
}
