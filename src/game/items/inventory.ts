import { ITEMS } from '@content/items/items';
import type { Recipe } from '@content/items/recipes';
import type { ItemDef, ItemId } from '@content/schemas/item.schema';

/** One slot's contents: `count` units of `item`; `charges` left in a charged item (a matchbox). */
export type Stack = {
  readonly item: ItemId;
  readonly count: number;
  readonly charges: number | null;
};

/**
 * What the player carries (GDD §7.10): the jhola's slots (tools, consumables), equipment in hand
 * (the torch, the radio), the pouch (keys, story items: unlimited, one of each), the letters
 * folder (document ids, P11.6) and the tale register (tale ids, P15). Immutable: every operation
 * returns a new inventory, so it lives in a zustand store as is and saves as plain data (P12).
 */
export type Inventory = {
  readonly slots: readonly (Stack | null)[];
  readonly equipment: readonly ItemId[];
  readonly pouch: readonly ItemId[];
  readonly letters: readonly string[];
  readonly tales: readonly string[];
};

export type ItemDefs = ReadonlyMap<ItemId, ItemDef>;

export function emptyInventory(slots: number): Inventory {
  return {
    slots: Array.from({ length: slots }, () => null),
    equipment: [],
    pouch: [],
    letters: [],
    tales: [],
  };
}

const defOf = (defs: ItemDefs, id: ItemId): ItemDef => {
  const def = defs.get(id);
  if (!def) throw new Error(`unknown item ${id}`);
  return def;
};

const inSlots = (def: ItemDef): boolean => def.category === 'tool' || def.category === 'consumable';

/** Units carried: summed over the slots, or 1 / 0 for equipment and the pouch. */
export function countOf(inv: Inventory, id: ItemId): number {
  if (inv.equipment.includes(id) || inv.pouch.includes(id)) return 1;
  let n = 0;
  for (const s of inv.slots) if (s?.item === id) n += s.count;
  return n;
}

export type AddResult = { readonly inv: Inventory; readonly added: number; readonly left: number };

/**
 * Adds `count` of `id`: equipment into the hands, keys and story items into the pouch (once
 * each), the rest onto stacks of the same item first, then into empty slots. What doesn't fit is
 * `left` (the jhola is full). `charges` defaults to a full item's.
 */
export function addItem(
  inv: Inventory,
  id: ItemId,
  count = 1,
  charges?: number,
  defs: ItemDefs = ITEMS,
): AddResult {
  const def = defOf(defs, id);
  if (count <= 0) return { inv, added: 0, left: 0 };
  if (!inSlots(def)) {
    const list = def.category === 'equipment' ? inv.equipment : inv.pouch;
    if (list.includes(id)) return { inv, added: 0, left: count };
    const next = [...list, id];
    return {
      inv: def.category === 'equipment' ? { ...inv, equipment: next } : { ...inv, pouch: next },
      added: 1,
      left: count - 1,
    };
  }
  const slots = [...inv.slots];
  let left = count;
  // Onto partial stacks (never for charged items: one each).
  if (def.charges === undefined) {
    for (let i = 0; i < slots.length && left > 0; i++) {
      const s = slots[i];
      if (s?.item !== id || s.count >= def.stack) continue;
      const take = Math.min(left, def.stack - s.count);
      slots[i] = { ...s, count: s.count + take };
      left -= take;
    }
  }
  for (let i = 0; i < slots.length && left > 0; i++) {
    if (slots[i]) continue;
    const take = Math.min(left, def.stack);
    slots[i] = {
      item: id,
      count: take,
      charges: def.charges === undefined ? null : Math.min(charges ?? def.charges, def.charges),
    };
    left -= take;
  }
  // Nothing fitted: the same inventory (a store update can skip it).
  if (left === count) return { inv, added: 0, left };
  return { inv: { ...inv, slots }, added: count - left, left };
}

/** Takes up to `count` units of `id` away (the last stacks first). */
export function removeItem(
  inv: Inventory,
  id: ItemId,
  count = 1,
): { readonly inv: Inventory; readonly removed: number } {
  if (count <= 0) return { inv, removed: 0 };
  if (inv.equipment.includes(id)) {
    return { inv: { ...inv, equipment: inv.equipment.filter((x) => x !== id) }, removed: 1 };
  }
  if (inv.pouch.includes(id)) {
    return { inv: { ...inv, pouch: inv.pouch.filter((x) => x !== id) }, removed: 1 };
  }
  const slots = [...inv.slots];
  let left = count;
  for (let i = slots.length - 1; i >= 0 && left > 0; i--) {
    const s = slots[i];
    if (s?.item !== id) continue;
    const take = Math.min(left, s.count);
    slots[i] = s.count - take > 0 ? { ...s, count: s.count - take } : null;
    left -= take;
  }
  if (left === count) return { inv, removed: 0 };
  return { inv: { ...inv, slots }, removed: count - left };
}

/**
 * Spends one use of `id`: a charge of a charged item (the emptiest first; an item spent to 0 is
 * gone) or one unit. Null when there's none to spend. Equipment and pouch items aren't spent.
 */
export function spendOne(inv: Inventory, id: ItemId): Inventory | null {
  let at = -1;
  for (let i = 0; i < inv.slots.length; i++) {
    const s = inv.slots[i];
    if (s?.item !== id) continue;
    const best = at === -1 ? null : inv.slots[at];
    if (at === -1 || (s.charges ?? 0) < (best?.charges ?? 0)) at = i;
  }
  const s = at === -1 ? null : inv.slots[at];
  if (!s) return null;
  const slots = [...inv.slots];
  if (s.charges !== null && s.charges > 1) slots[at] = { ...s, charges: s.charges - 1 };
  else slots[at] = s.count > 1 ? { ...s, count: s.count - 1 } : null;
  return { ...inv, slots };
}

export type CombineResult =
  | {
      readonly ok: true;
      readonly inv: Inventory;
      readonly recipe: Recipe;
    }
  | { readonly ok: false; readonly reason: 'no-recipe' | 'missing' | 'no-room' };

/** The recipe for two items, either order, or null. */
export function findRecipe(recipes: readonly Recipe[], a: ItemId, b: ItemId): Recipe | null {
  return recipes.find((r) => (r.a === a && r.b === b) || (r.a === b && r.b === a)) ?? null;
}

/**
 * Combines two carried items by their recipe (GDD §7.10): spends one use of each item it names,
 * then adds what it makes (room permitting: a slot the spend emptied counts). Loading a cell
 * leaves the inventory one cell lighter; the torch or radio refills from `recipe.loads`.
 */
export function combine(
  inv: Inventory,
  a: ItemId,
  b: ItemId,
  recipes: readonly Recipe[],
  defs: ItemDefs = ITEMS,
): CombineResult {
  const recipe = findRecipe(recipes, a, b);
  if (!recipe) return { ok: false, reason: 'no-recipe' };
  if (countOf(inv, recipe.a) === 0 || countOf(inv, recipe.b) === 0) {
    return { ok: false, reason: 'missing' };
  }
  let next = inv;
  for (const id of recipe.spends) {
    const spent = spendOne(next, id);
    if (!spent) return { ok: false, reason: 'missing' };
    next = spent;
  }
  if (recipe.makes) {
    const added = addItem(next, recipe.makes, 1, undefined, defs);
    if (added.left > 0) return { ok: false, reason: 'no-room' };
    next = added.inv;
  }
  return { ok: true, inv: next, recipe };
}

/** Files a document in the letters folder (once). */
export function addLetter(inv: Inventory, documentId: string): Inventory {
  return inv.letters.includes(documentId) ? inv : { ...inv, letters: [...inv.letters, documentId] };
}

/** Records a tale in the register (once). */
export function addTale(inv: Inventory, taleId: string): Inventory {
  return inv.tales.includes(taleId) ? inv : { ...inv, tales: [...inv.tales, taleId] };
}

/** Takes a tale out of the register (P15.7: the Vetala burns one for a wrong answer). */
export function removeTale(inv: Inventory, taleId: string): Inventory {
  return inv.tales.includes(taleId)
    ? { ...inv, tales: inv.tales.filter((t) => t !== taleId) }
    : inv;
}
