import { CHUDAIL_TUNING } from '@content/creatures/chudail';
import { PISHACH_TUNING } from '@content/creatures/pishach';
import { createChudailBrain } from './chudail/brain';
import type { CreatureKinds } from './creature-runtime';
import { createPishachBrain } from './pishach/brain';

/**
 * Every creature kind the runtime can spawn (P14.2b, ARCHITECTURE §15): its tuning, who a ward
 * must hold back, iron's reach and its brain. Adding a creature: its tuning in
 * `content/creatures/<id>.ts`, its brain in `game/ai/<id>/`, an entry here and its body in
 * `Creatures.tsx`.
 */
export function createCreatureKinds(): CreatureKinds {
  return {
    chudail: {
      kind: 'chudail',
      tuning: CHUDAIL_TUNING,
      warded: 'chudail',
      ironM: CHUDAIL_TUNING.iron.brandishM,
      createBrain: (sim, world, onState) => createChudailBrain(sim, world, CHUDAIL_TUNING, onState),
    },
    pishach: {
      kind: 'pishach',
      tuning: PISHACH_TUNING,
      warded: 'pishach',
      ironM: null,
      createBrain: (sim, world, onState) => createPishachBrain(sim, world, PISHACH_TUNING, onState),
    },
  };
}
