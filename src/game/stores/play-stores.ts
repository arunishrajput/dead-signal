import type { InventoryService } from '@game/items/inventory-service';
import type { LockPort } from '@game/narrative/locks';
import type { SavePort } from '@game/save/save-points';
import type { ExamineControls, ExamineStore } from './examine.store';
import { createExamineStore } from './examine.store';
import type { FlagsStore } from './flags.store';
import { createFlagsStore } from './flags.store';
import type { InteractionStore } from './interaction.store';
import { createInteractionStore } from './interaction.store';
import type { InventoryStore } from './inventory.store';
import { createInventoryStore } from './inventory.store';
import type { ItemIconsStore } from './item-icons.store';
import { createItemIconsStore } from './item-icons.store';
import type { JournalStore } from './journal.store';
import { createJournalStore } from './journal.store';
import type { MapStore, WatchStore } from './map.store';
import { createMapStore, createWatchStore } from './map.store';
import type { MetaStore } from './meta.store';
import { createMetaStore } from './meta.store';
import type { OverlayStore } from './overlay.store';
import { createOverlayStore } from './overlay.store';
import type { RadioStore } from './radio.store';
import { createRadioStore } from './radio.store';
import type { StoryStore } from './story.store';
import { createStoryStore } from './story.store';
import type { WorldDeltasStore } from './world-deltas.store';
import { createWorldDeltasStore } from './world-deltas.store';

/**
 * The game's services the UI may call while a game is mounted (null otherwise). The game sets
 * them on mount and clears them on unmount; the UI reads them at call time, never caches them.
 */
export type PlayPorts = {
  /** The jhola's use and combine (P11.3–P11.4). */
  inventory: InventoryService | null;
  /** Turning and zooming the examined item (P11.5), while one is shown. */
  examine: ExamineControls | null;
  /** Saving from a Deep Sthaan's slot list (P12.4). */
  saves: SavePort | null;
  /** Turning a combination lock's wheels (P17.1), while a game is mounted. */
  locks: LockPort | null;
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
  /** The examined item and the details found on it (P11.5). */
  readonly examine: ExamineStore;
  /** The story's flags (P11.5 first; P15's narrative). */
  readonly flags: FlagsStore;
  /** The radio's dial (P11.7). */
  readonly radio: RadioStore;
  /** How the player changed the world (P11.10; P12 saves it). */
  readonly world: WorldDeltasStore;
  /** Bhola's map: places found, the player near a landmark (P11.8). */
  readonly map: MapStore;
  /** The wristwatch (P11.8). */
  readonly watch: WatchStore;
  /** The meta scares armed for the UI (P14.3). */
  readonly meta: MetaStore;
  /** Vikram's diary: objectives and notes (P15.1). */
  readonly journal: JournalStore;
  /** The story's progress: fired triggers (P15.2), the chapter (P15.4). */
  readonly story: StoryStore;
  readonly ports: PlayPorts;
};

export function createPlayStores(): PlayStores {
  return {
    interaction: createInteractionStore(),
    inventory: createInventoryStore(),
    overlay: createOverlayStore(),
    icons: createItemIconsStore(),
    examine: createExamineStore(),
    flags: createFlagsStore(),
    radio: createRadioStore(),
    world: createWorldDeltasStore(),
    map: createMapStore(),
    watch: createWatchStore(),
    meta: createMetaStore(),
    journal: createJournalStore(),
    story: createStoryStore(),
    ports: { inventory: null, examine: null, saves: null, locks: null },
  };
}

/**
 * Puts the session's stores back to a new game's (P12.3): the stores outlive a game scene, so a
 * new session (a new game, a load, a retry) starts from here before its save, if any, applies.
 * The items' pictures stay: they're the same for every game.
 */
export function resetPlayStores(play: PlayStores): void {
  play.interaction.setState(createInteractionStore().getState(), true);
  play.inventory.setState(createInventoryStore().getState(), true);
  play.overlay.setState(createOverlayStore().getState(), true);
  play.examine.setState(createExamineStore().getState(), true);
  play.flags.setState(createFlagsStore().getState(), true);
  play.radio.setState(createRadioStore().getState(), true);
  play.world.setState(createWorldDeltasStore().getState(), true);
  play.map.setState(createMapStore().getState(), true);
  play.watch.setState(createWatchStore().getState(), true);
  play.meta.setState(createMetaStore().getState(), true);
  play.journal.setState(createJournalStore().getState(), true);
  play.story.setState(createStoryStore().getState(), true);
}
