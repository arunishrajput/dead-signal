import type { NoiseTuning } from '@content/tuning/noise';
import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { GameEventBus } from '@game/events';
import { jumpSpeed } from './movement';
import { landingNoiseM, movementNoiseM, surfaceFactor } from './noise';
import type { PlayerSim } from './player-sim';

type NoiseDeps = {
  readonly sim: PlayerSim;
  readonly tuning: PlayerTuning;
  readonly noise: NoiseTuning;
  readonly events: GameEventBus;
};

/**
 * The player's noise (GDD §7.4, `update` phase). Keeps `sim.noiseRadiusM` current (footfalls by
 * ground speed and surface, or exhausted breathing, whichever is louder) and sends it as a
 * `noise:emitted` pulse `pulseHz` times a second while it's above zero. Landings make their own
 * one-off noise from `player:landed`.
 */
export function createNoiseSystem({ sim, tuning, noise, events }: NoiseDeps): System {
  let sincePulseS = 0;
  let unsubscribe = (): void => {};
  return {
    id: 'player.noise',
    phase: 'update',
    enabled: true,
    init: () => {
      unsubscribe = events.on('player:landed', (landing) => {
        const jumpLandMps = jumpSpeed(tuning.jump.apexM, tuning.gravityMps2);
        const radius =
          landingNoiseM(landing.fallSpeedMps, jumpLandMps, noise) *
          surfaceFactor(landing.surface, noise);
        if (radius > 0)
          events.emit('noise:emitted', { pos: landing.pos, radius, source: 'player' });
      });
    },
    update: (_, dtS) => {
      const footfalls = sim.grounded
        ? movementNoiseM(sim.groundSpeedMps, sim.stance, tuning.move, noise) *
          surfaceFactor(sim.surface, noise)
        : 0;
      const breathing = sim.stamina.exhausted ? noise.radiusM.exhaustedBreathing : 0;
      sim.noiseRadiusM = Math.max(footfalls, breathing);

      sincePulseS += dtS;
      const periodS = 1 / noise.pulseHz;
      if (sincePulseS < periodS) return;
      sincePulseS %= periodS;
      if (sim.noiseRadiusM > 0) {
        events.emit('noise:emitted', {
          pos: { x: sim.feet.x, y: sim.feet.y, z: sim.feet.z },
          radius: sim.noiseRadiusM,
          source: 'player',
        });
      }
    },
    dispose: () => unsubscribe(),
  };
}
