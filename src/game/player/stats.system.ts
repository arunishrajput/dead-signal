import { HUD_TUNING } from '@content/tuning/hud';
import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { PlayerStatsStore } from '@game/stores/player-stats.store';
import { sampleStats } from '@game/stores/player-stats.store';
import type { Flashlight } from './flashlight';
import type { PlayerSim } from './player-sim';

type StatsDeps = {
  readonly sim: PlayerSim;
  readonly flashlight: Flashlight;
  readonly store: PlayerStatsStore;
  readonly tuning: PlayerTuning;
};

/**
 * Publishes the player's stats for the UI (`lateUpdate`, ≤10 Hz, ARCHITECTURE §7): samples the hot
 * sim, and writes the store only when a shown value changed, so React re-renders at most 10 times
 * a second and not at all while nothing changes.
 */
export function createStatsSystem({ sim, flashlight, store, tuning }: StatsDeps): System {
  return {
    id: 'player.stats',
    phase: 'lateUpdate',
    tickHz: HUD_TUNING.publishHz,
    enabled: true,
    update: () => {
      const next = sampleStats(store.getState(), {
        stamina: sim.stamina.value,
        staminaMax: tuning.stamina.max,
        exhausted: sim.stamina.exhausted,
        charge: flashlight.charge,
        torchOn: flashlight.on,
        beamLevel: flashlight.level,
      });
      if (next) store.setState(next, true);
    },
  };
}
