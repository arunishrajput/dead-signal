import { ITEMS } from '@content/items/items';
import type { Recipe } from '@content/items/recipes';
import { RECIPES } from '@content/items/recipes';
import type { ItemId, ItemUse } from '@content/schemas/item.schema';
import type { GameEventBus, Vec3 } from '@game/events';
import type { InventoryStore } from '@game/stores/inventory.store';
import type { CombineResult, ItemDefs } from './inventory';
import {
  addItem,
  addLetter,
  addTale,
  combine,
  countOf,
  removeItem,
  removeTale,
  spendOne,
} from './inventory';

/** What using an item came to. */
export type UseOutcome =
  | { readonly ok: true; readonly use: ItemUse }
  | { readonly ok: false; readonly reason: 'missing' | 'no-use' | 'no-target' | CombineFail };

type CombineFail = Extract<CombineResult, { ok: false }>['reason'];

/**
 * The only writer of the inventory store (P11.3, ARCHITECTURE §14): the pure model's operations
 * applied to the store, with their events. Using an item runs its behaviour: a cell loads the
 * torch (else the radio), oil fills a diya; behaviours other systems own (`equipRadio`,
 * `lightMatch`, `placeDiya`, `driveNail`, `pourSalt`) are announced as `item:used` for them.
 */
export type InventoryService = {
  /**
   * Adds up to `count`; returns how many fitted. From the world (`from`): `item:picked` for what
   * fitted, `inventory:full` when something didn't.
   */
  add(
    id: ItemId,
    count?: number,
    opts?: { readonly charges?: number; readonly from?: { entityId: string; pos: Vec3 } },
  ): number;
  remove(id: ItemId, count?: number): number;
  /** One charge or one unit; false when there's none. */
  spend(id: ItemId): boolean;
  combine(a: ItemId, b: ItemId): CombineResult;
  use(id: ItemId): UseOutcome;
  count(id: ItemId): number;
  addLetter(documentId: string): void;
  addTale(taleId: string): void;
  removeTale(taleId: string): void;
};

export function createInventoryService(deps: {
  readonly store: InventoryStore;
  readonly events: GameEventBus;
  readonly defs?: ItemDefs;
  readonly recipes?: readonly Recipe[];
}): InventoryService {
  const { store, events } = deps;
  const defs = deps.defs ?? ITEMS;
  const recipes = deps.recipes ?? RECIPES;
  const get = () => store.getState();
  const set = (inv: ReturnType<typeof get>): void => {
    if (inv !== get()) store.setState(inv, true);
  };

  const service: InventoryService = {
    add(id, count = 1, opts) {
      const r = addItem(get(), id, count, opts?.charges, defs);
      set(r.inv);
      const from = opts?.from;
      if (from && r.added > 0) {
        events.emit('item:picked', {
          itemId: id,
          entityId: from.entityId,
          count: r.added,
          pos: { ...from.pos },
        });
      }
      if (r.left > 0) events.emit('inventory:full', { itemId: id });
      return r.added;
    },
    remove(id, count = 1) {
      const r = removeItem(get(), id, count);
      set(r.inv);
      return r.removed;
    },
    spend(id) {
      const next = spendOne(get(), id);
      if (!next) return false;
      set(next);
      return true;
    },
    combine(a, b) {
      const r = combine(get(), a, b, recipes, defs);
      if (!r.ok) return r;
      set(r.inv);
      events.emit('item:combined', {
        a,
        b,
        makes: r.recipe.makes ?? null,
        loads: r.recipe.loads ?? null,
      });
      return r;
    },
    use(id) {
      const def = defs.get(id);
      if (!def || countOf(get(), id) === 0) return { ok: false, reason: 'missing' };
      switch (def.use) {
        case 'none':
          return { ok: false, reason: 'no-use' };
        case 'loadCell': {
          const target = countOf(get(), 'item:torch') > 0 ? 'item:torch' : 'item:radio';
          if (countOf(get(), target) === 0) return { ok: false, reason: 'no-target' };
          const r = service.combine(id, target);
          return r.ok ? { ok: true, use: def.use } : { ok: false, reason: r.reason };
        }
        case 'fillDiya': {
          if (countOf(get(), 'item:diya') === 0) return { ok: false, reason: 'no-target' };
          const r = service.combine(id, 'item:diya');
          return r.ok ? { ok: true, use: def.use } : { ok: false, reason: r.reason };
        }
        default:
          events.emit('item:used', { itemId: id, use: def.use });
          return { ok: true, use: def.use };
      }
    },
    count: (id) => countOf(get(), id),
    addLetter(documentId) {
      set(addLetter(get(), documentId));
    },
    addTale(taleId) {
      set(addTale(get(), taleId));
    },
    removeTale(taleId) {
      set(removeTale(get(), taleId));
    },
  };
  return service;
}
