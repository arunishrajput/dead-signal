import { PISHACH_TUNING } from '@content/creatures/pishach';
import { exposeDebug } from '@engine/debug/ds';
import type { CreatureKindDef } from '../creature-runtime';
import { createPishachBrain } from './brain';
import { createPackRegistry, packBeingSpawned } from './pack';

/**
 * The Pishach as a creature kind (P14.2b, P14.4): its tuning, salt and diyas hold it back, iron
 * does nothing, and its brain. One per creature runtime (`kinds.ts`): the packs, the player's
 * scent trail and the focus beam's one-at-a-time rule live in this closure (`pack.ts`'s registry).
 * A Pishach spawned by `spawnPack` joins the pack being spawned; one spawned alone (the debug
 * `spawn`, a save's roster) joins the nearest pack with room, else starts its own.
 * Debug: `__DS__.pishach.packs()` (the packs as plain data), `__DS__.pishach.freezes()` (the
 * beam's freezes).
 */
export function createPishachKind(): CreatureKindDef {
  const reg = createPackRegistry(PISHACH_TUNING);
  let exposed = false;
  return {
    kind: 'pishach',
    tuning: PISHACH_TUNING,
    warded: 'pishach',
    ironM: null,
    createBrain: (sim, world, onState) => {
      if (!exposed) {
        // Exposed once this kind's runtime spawns one (a remount's new kind replaces it).
        exposed = true;
        exposeDebug('pishach', {
          packs: () => reg.snapshot(),
          /** The focus beam's freezes (each a `creature:stunned` by `beam`), oldest first. */
          freezes: () => reg.freezes.map((f) => ({ ...f })),
        });
      }
      const member = reg.join(sim, packBeingSpawned());
      return createPishachBrain(sim, world, PISHACH_TUNING, reg, member, onState);
    },
  };
}
