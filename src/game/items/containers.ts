import type { ItemId } from '@content/schemas/item.schema';
import { INTERACTION_TUNING } from '@content/tuning/interaction';
import type { PrefabContainer } from '@game/buildings/prefab-expand';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';
import type { InventoryService } from './inventory-service';

/**
 * A built POI's containers (P11.10): each an `open` interactable at its spot until emptied. A
 * locked one offers Unlock while its key is carried (and stays unlocked), says Locked for a
 * moment after a try without it (`container:locked`). Opening gives what fits
 * (`item:picked`); what doesn't stays in it; the last item out announces `container:emptied`.
 * `emptied` (the world deltas) skips those already emptied. `now` is in ms. Returns the remover.
 */
export function registerContainers(
  registry: InteractableRegistry,
  inventory: InventoryService,
  events: GameEventBus,
  containers: readonly PrefabContainer[],
  emptied: readonly string[],
  now: () => number = () => performance.now(),
): () => void {
  const removers = new Map<string, () => void>();
  for (const c of containers) {
    if (emptied.includes(c.id)) continue;
    const left = c.items.map((i) => ({ ...i }));
    let locked = c.key !== undefined;
    let triedAtMs = Number.NEGATIVE_INFINITY;
    const [x, y, z] = c.position;
    const hasKey = (): boolean => c.key !== undefined && inventory.count(c.key) > 0;
    removers.set(
      c.id,
      registry.add({
        id: c.id,
        kind: 'open',
        point: { x, y, z },
        verb: () => {
          if (!locked) return 'open';
          if (hasKey()) return 'unlock';
          return now() - triedAtMs < INTERACTION_TUNING.lockedNoteS * 1000 ? 'locked' : 'open';
        },
        holdS: () => 0,
        available: () => left.length > 0,
        hint: null,
        interact: () => {
          if (locked) {
            if (!hasKey()) {
              triedAtMs = now();
              events.emit('container:locked', { id: c.id, pos: { x, y, z } });
              return;
            }
            locked = false;
          }
          for (let i = 0; i < left.length; ) {
            const it = left[i];
            if (!it) break;
            const added = inventory.add(it.item as ItemId, it.count, {
              ...(it.charges === undefined ? {} : { charges: it.charges }),
              from: { entityId: c.id, pos: { x, y, z } },
            });
            it.count -= added;
            if (it.count > 0) i++;
            else left.splice(i, 1);
          }
          if (left.length > 0) return;
          events.emit('container:emptied', { id: c.id });
          removers.get(c.id)?.();
          removers.delete(c.id);
        },
      }),
    );
  }
  return () => {
    for (const remove of removers.values()) remove();
    removers.clear();
  };
}
