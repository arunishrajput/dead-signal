import { SAVE_TUNING } from '@content/tuning/save';
import type { SaveManager } from '@engine/save/manager';
import { createSaveManager } from '@engine/save/manager';
import type { SaveStorage } from '@engine/save/types';
import type { CreatureRoster } from '@game/ai/creature-roster';
import type { Director } from '@game/ai/director/director';
import type { FearState } from '@game/ai/fear/fear';
import type { PlayerHabits } from '@game/ai/habits';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { Flashlight } from '@game/player/flashlight';
import type { PlayerPose } from '@game/player/pose';
import type { RadioItemState } from '@game/radio/radio-item';
import type { PlayStores } from '@game/stores/play-stores';
import {
  createAiSlice,
  createDirectorSlice,
  createFearSlice,
  createInventorySlice,
  createNarrativeSlice,
  createPlayerSlice,
  createRadioSlice,
  createStorySlice,
  createWorldSlice,
} from './slices';

/** This game's save manager over `storage` (ARCHITECTURE §17): its format, version and keys. */
export function createGameSaveManager(
  storage: SaveStorage,
  options: { readonly gameVersion: string; readonly now?: () => number },
): SaveManager {
  return createSaveManager({
    storage,
    format: SAVE_TUNING.format,
    gameVersion: options.gameVersion,
    keys: { save: SAVE_TUNING.keys.save, quarantine: SAVE_TUNING.keys.quarantine },
    ...(options.now ? { now: options.now } : {}),
  });
}

/** What a game session saves: GameRoot's state and the app's play stores. */
export type GameSliceDeps = {
  readonly time: GameTime;
  readonly weather: Weather;
  readonly pose: PlayerPose;
  readonly torch: Flashlight;
  readonly radio: RadioItemState;
  readonly play: PlayStores;
  /** What the creatures have learned of the player (P13.3), saved in the AI slice. */
  readonly habits: PlayerHabits;
  /** The creatures abroad (P13.6), saved and respawned. */
  readonly roster: CreatureRoster;
  /** The heart (P14.1). */
  readonly fear: FearState;
  /** The Horror Director (P14.2). */
  readonly director: Director;
};

/**
 * Registers every slice of a session. The clock and the player are required (a save without them
 * can't place you), and so is what carries the story's progress: the inventory, the world's deltas,
 * the narrative and the story (P18.6: a save whose story failed loaded as a fresh night, silently,
 * and the next autosave overwrote the good slot). The clock loads before the weather, whose state
 * follows the time.
 */
export function registerGameSlices(manager: SaveManager, deps: GameSliceDeps): () => void {
  const { play } = deps;
  const removers = [
    manager.register(deps.time.saveSlice, { required: true, order: -2 }),
    manager.register(deps.weather.saveSlice, { order: -1 }),
    manager.register(createPlayerSlice(deps.pose, deps.torch), { required: true }),
    manager.register(createInventorySlice(play.inventory), { required: true }),
    manager.register(createWorldSlice(play.world), { required: true }),
    manager.register(createNarrativeSlice(play.flags, play.map, play.journal), { required: true }),
    manager.register(createStorySlice(play.story), { required: true }),
    manager.register(createRadioSlice(deps.radio)),
    manager.register(createAiSlice(deps.habits, deps.roster)),
    manager.register(createFearSlice(deps.fear)),
    manager.register(createDirectorSlice(deps.director)),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
