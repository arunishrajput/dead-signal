import type { AiTuning } from '@content/tuning/ai';
import type { Scheduler, System } from '@engine/core/scheduler';
import { exposeDebugState } from '@engine/debug/ds';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import type { PlayerHabits } from './habits';
import {
  decayRoutes,
  habitsToSave,
  recordPass,
  recordToggle,
  routeCell,
  routeKey,
  sampleTorch,
} from './habits';

type HabitsDeps = {
  readonly habits: PlayerHabits;
  /** Where the player stands (read only). */
  readonly pose: Readonly<PlayerPose>;
  readonly events: GameEventBus;
  readonly tuning: AiTuning;
  /**
   * The torch, read every tick for whether it's on (a loaded game can start with it lit and no
   * toggle). Without it the state follows `flashlight:toggled` alone.
   */
  readonly torch?: { readonly on: boolean };
};

// Packs a cell's indices into one number for the key cache (|index| < 2^20 cells: ±12 000 km at 12 m).
const CELL_OFFSET = 2 ** 20;
const CELL_SPAN = 2 ** 21;

/**
 * Tracks the player's habits (GDD §8.1 "She learns"), `update` phase at `routes.sampleHz`: a pass
 * each time the player enters another route cell (the first sample, a spawn or a load, isn't one),
 * routes fading, the torch's on-share and toggles a minute (`flashlight:toggled`). Hides are
 * recorded by the hiding code (P13.7: `recordHide` / `recordFooled`). Stops while paused with the
 * rest of the simulation. Allocation-free per tick: a cell's key string is made once and cached.
 */
export function createHabitsSystem({ habits, pose, events, tuning, torch }: HabitsDeps): System {
  let torchOn = torch?.on ?? false;
  let cellX = Number.NaN;
  let cellZ = Number.NaN;
  const keys = new Map<number, string>();
  let unsubscribe = (): void => {};

  const keyOf = (ix: number, iz: number): string => {
    const packed = (ix + CELL_OFFSET) * CELL_SPAN + (iz + CELL_OFFSET);
    let key = keys.get(packed);
    if (key === undefined) {
      // Bounded: a long walk through new country starts the cache over.
      if (keys.size >= tuning.routes.maxCells * 4) keys.clear();
      key = routeKey(ix, iz);
      keys.set(packed, key);
    }
    return key;
  };

  return {
    id: 'ai.habits',
    phase: 'update',
    tickHz: tuning.routes.sampleHz,
    enabled: true,
    init: () => {
      unsubscribe = events.on('flashlight:toggled', (e) => {
        torchOn = e.on;
        recordToggle(habits, tuning.torch);
      });
    },
    update: (_, dtS) => {
      if (torch) torchOn = torch.on;
      sampleTorch(habits, torchOn, dtS, tuning.torch);
      decayRoutes(habits, dtS, tuning.routes);
      const ix = routeCell(pose.x, tuning.routes.cellM);
      const iz = routeCell(pose.z, tuning.routes.cellM);
      if (ix === cellX && iz === cellZ) return;
      const first = Number.isNaN(cellX);
      cellX = ix;
      cellZ = iz;
      if (!first) recordPass(habits, keyOf(ix, iz), tuning.routes);
    },
    dispose: () => unsubscribe(),
  };
}

/**
 * Registers the habits tracker and exposes the habits as `__DS__.state().ai.habits` (the save
 * slice's shape). Returns the remover.
 */
export function registerHabits(scheduler: Scheduler, deps: HabitsDeps): () => void {
  const removers = [
    scheduler.register(createHabitsSystem(deps)),
    exposeDebugState('ai', () => ({ habits: habitsToSave(deps.habits) })),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
