import { PISHACH_TUNING } from '@content/creatures/pishach';
import type { CreatureKindDef } from '../creature-runtime';
import { createPishachBrain } from './brain';

/**
 * The Pishach as a creature kind (P14.2b; P14.4 makes it a pack): its tuning, salt and diyas
 * hold it back, iron does nothing, and its brain. One per creature runtime (`kinds.ts`), so state
 * shared by a pack lives in this closure.
 */
export function createPishachKind(): CreatureKindDef {
  return {
    kind: 'pishach',
    tuning: PISHACH_TUNING,
    warded: 'pishach',
    ironM: null,
    createBrain: (sim, world, onState) => createPishachBrain(sim, world, PISHACH_TUNING, onState),
  };
}
