import type { ItemId } from '@content/schemas/item.schema';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { InventoryStore } from '@game/stores/inventory.store';
import type { InventoryService } from './inventory-service';

/**
 * `__DS__.inventory.{get(), add(id, n?), remove(id, n?), use(id), combine(a, b), addLetter(id),
 * addTale(id)}` and
 * `__DS__.state().inventory` (slots as `item×count[charges]`, equipment, pouch, letters, tales).
 * Returns the remover.
 */
export function exposeInventory(service: InventoryService, store: InventoryStore): () => void {
  const removers = [
    exposeDebug('inventory', {
      get: () => store.getState(),
      add: (id: ItemId, n = 1) => service.add(id, n),
      remove: (id: ItemId, n = 1) => service.remove(id, n),
      use: (id: ItemId) => service.use(id),
      combine: (a: ItemId, b: ItemId) => service.combine(a, b),
      /** Files a document in the letters folder (P11.6's tests; the world's papers later). */
      addLetter: (documentId: string) => service.addLetter(documentId),
      /** Records a tale in the register (P15's tests; the radio, tapes and letters later). */
      addTale: (taleId: string) => service.addTale(taleId),
    }),
    exposeDebugState('inventory', () => {
      const inv = store.getState();
      return {
        slots: inv.slots.map((s) =>
          s ? `${s.item}×${s.count}${s.charges === null ? '' : `[${s.charges}]`}` : null,
        ),
        equipment: [...inv.equipment],
        pouch: [...inv.pouch],
        letters: inv.letters.length,
        tales: inv.tales.length,
      };
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
