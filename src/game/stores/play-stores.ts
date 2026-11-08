import type { InteractionStore } from './interaction.store';
import { createInteractionStore } from './interaction.store';

/**
 * What play publishes for the UI outside the game's React tree (ARCHITECTURE §7): one bundle,
 * created once by the app and passed down, so each new feed (the prompt now; the inventory and
 * the overlays next) doesn't thread a prop of its own through the shell.
 */
export type PlayStores = {
  /** The interaction prompt (P11.1). */
  readonly interaction: InteractionStore;
};

export function createPlayStores(): PlayStores {
  return { interaction: createInteractionStore() };
}
