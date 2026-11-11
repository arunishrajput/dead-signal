import type { System } from '@engine/core/scheduler';
import type { CreatureSim } from '../creature';
import type { FootprintEmitter } from './emitter';
import type { FootprintTrail } from './trail';

/** The prints' clock: sim seconds since mount (stops while paused); debug can push it on. */
export type FootprintsClock = { nowS: number };

/**
 * `ai.footprints` (update phase, order 45: after the creatures' locomotion at −1 and their bodies
 * at 40): advances the prints' clock, lays the prints her movement made this frame, and drops the
 * prints whose life is over. The renderer draws the trail as it stands after this.
 */
export function createFootprintsSystem(deps: {
  readonly creatures: () => readonly CreatureSim[];
  readonly emitter: FootprintEmitter;
  readonly trail: FootprintTrail;
  readonly clock: FootprintsClock;
  /** Draws the trail as it stands now (the renderer's sync), after the update. */
  readonly draw?: (trail: FootprintTrail, nowS: number) => void;
}): System {
  const { creatures, emitter, trail, clock, draw } = deps;
  return {
    id: 'ai.footprints',
    phase: 'update',
    order: 45,
    enabled: true,
    update: (_ctx, dtS) => {
      clock.nowS += dtS;
      emitter.step(creatures(), clock.nowS);
      trail.expire(clock.nowS);
      draw?.(trail, clock.nowS);
    },
  };
}
