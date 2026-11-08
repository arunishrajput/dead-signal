import { SPOT_INTERACTIONS } from '@content/interaction/spots';
import type { PrefabSpot } from '@game/buildings/prefab-expand';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from './registry';

/**
 * A built POI's interactable spots (P11.1): each whose kind `SPOT_INTERACTIONS` knows becomes an
 * interactable at its point (no mesh of its own: the props are merged, so no hint), announcing
 * `interactable:used` when used. Returns the remover.
 */
export function registerSpots(
  registry: InteractableRegistry,
  events: GameEventBus,
  spots: readonly PrefabSpot[],
): () => void {
  const removers: (() => void)[] = [];
  for (const spot of spots) {
    const def = SPOT_INTERACTIONS[spot.kind];
    if (!def) continue;
    const [x, y, z] = spot.position;
    removers.push(
      registry.add({
        id: spot.id,
        kind: def.kind,
        point: { x, y, z },
        verb: () => def.verb,
        holdS: () => def.holdS,
        available: () => true,
        hint: null,
        interact: () =>
          events.emit('interactable:used', {
            id: spot.id,
            kind: def.kind,
            tag: spot.kind,
            pos: { x, y, z },
          }),
      }),
    );
  }
  return () => {
    for (const remove of removers) remove();
  };
}
