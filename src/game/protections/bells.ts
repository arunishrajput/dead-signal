import { PROTECTION_TUNING } from '@content/tuning/protections';
import type { CreatureRuntime } from '@game/ai/creature-runtime';
import type { GameEventBus } from '@game/events';

/**
 * Temple bells (P14.2b, GDD §7.6): a POI's `bell` spot rung (`interactable:used`, tag `bell`) is
 * heard 40 m off (`noise:emitted`: it draws creatures later) and, the first time that bell rings
 * each night, stuns every creature within 25 m for 4 s (`CreatureRuntime.stunNear`). Announces
 * `bell:rung`. Which bells have rung is per session (not saved: a load gives a bell back).
 */
export function registerBells(deps: {
  readonly events: GameEventBus;
  readonly creatures: { readonly current: CreatureRuntime | null };
  /** The night in progress (`GameTime.night`). */
  readonly night: () => number;
}): () => void {
  const t = PROTECTION_TUNING.bell;
  const rung = new Set<string>();
  return deps.events.on('interactable:used', (e) => {
    if (e.tag !== 'bell') return;
    const key = `${e.id}@${deps.night()}`;
    const stuns = !rung.has(key);
    rung.add(key);
    deps.events.emit('noise:emitted', { pos: e.pos, radius: t.heardM, source: 'object' });
    const stunned = stuns
      ? (deps.creatures.current?.stunNear(e.pos.x, e.pos.z, t.stunM, t.stunS, 'bell') ?? 0)
      : 0;
    deps.events.emit('bell:rung', { id: e.id, pos: e.pos, stuns, stunned });
  });
}
