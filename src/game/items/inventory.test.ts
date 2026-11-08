import { RECIPES } from '@content/items/recipes';
import { describe, expect, it } from 'vitest';
import type { Inventory } from './inventory';
import {
  addItem,
  addLetter,
  addTale,
  combine,
  countOf,
  emptyInventory,
  removeItem,
  spendOne,
} from './inventory';

const fill = (inv: Inventory, items: [string, number][]): Inventory =>
  items.reduce((acc, [id, n]) => addItem(acc, id as `item:${string}`, n).inv, inv);

describe('inventory capacity and stacking', () => {
  it('stacks cells four to a slot, then opens a new slot', () => {
    const r = addItem(emptyInventory(8), 'item:cell', 6);
    expect(r.added).toBe(6);
    expect(r.inv.slots[0]).toEqual({ item: 'item:cell', count: 4, charges: null });
    expect(r.inv.slots[1]).toEqual({ item: 'item:cell', count: 2, charges: null });
    // Topping up fills the partial stack first.
    const more = addItem(r.inv, 'item:cell', 3);
    expect(more.inv.slots[1]?.count).toBe(4);
    expect(more.inv.slots[2]?.count).toBe(1);
    expect(countOf(more.inv, 'item:cell')).toBe(9);
  });

  it('keeps charged items one to a slot, full unless told', () => {
    const r = addItem(emptyInventory(8), 'item:matches', 2);
    expect(r.inv.slots[0]).toEqual({ item: 'item:matches', count: 1, charges: 10 });
    expect(r.inv.slots[1]).toEqual({ item: 'item:matches', count: 1, charges: 10 });
    const used = addItem(emptyInventory(8), 'item:salt', 1, 2);
    expect(used.inv.slots[0]?.charges).toBe(2);
  });

  it('refuses what does not fit: eight slots', () => {
    const full = fill(emptyInventory(8), [
      ['item:cell', 16],
      ['item:nail', 3],
      ['item:matches', 1],
      ['item:salt', 1],
      ['item:oil', 1],
    ]);
    expect(full.slots.every((s) => s !== null)).toBe(true);
    const r = addItem(full, 'item:diya', 2);
    expect(r).toMatchObject({ added: 0, left: 2 });
    expect(r.inv).toBe(full);
    // Stacking still fits into a partial stack when the slots are full.
    const lessCells = removeItem(full, 'item:cell', 1).inv;
    expect(addItem(lessCells, 'item:cell', 2)).toMatchObject({ added: 1, left: 1 });
  });

  it('puts equipment in hand and keys and story items in the pouch, once each', () => {
    let inv = emptyInventory(8);
    inv = addItem(inv, 'item:torch').inv;
    inv = addItem(inv, 'item:key-dhaba-back-room').inv;
    inv = addItem(inv, 'item:payal').inv;
    expect(inv.equipment).toEqual(['item:torch']);
    expect(inv.pouch).toEqual(['item:key-dhaba-back-room', 'item:payal']);
    expect(inv.slots.every((s) => s === null)).toBe(true);
    expect(addItem(inv, 'item:payal')).toMatchObject({ added: 0, left: 1 });
  });

  it('removes from the last stacks first', () => {
    const inv = addItem(emptyInventory(8), 'item:cell', 6).inv;
    const r = removeItem(inv, 'item:cell', 3);
    expect(r.removed).toBe(3);
    expect(r.inv.slots[0]?.count).toBe(3);
    expect(r.inv.slots[1]).toBeNull();
    expect(removeItem(r.inv, 'item:cell', 9).removed).toBe(3);
  });

  it('spends a charge, then the item; the emptiest matchbox first', () => {
    let inv = addItem(emptyInventory(8), 'item:matches', 1, 1).inv;
    inv = addItem(inv, 'item:matches', 1, 5).inv;
    const once = spendOne(inv, 'item:matches');
    expect(once?.slots[0]).toBeNull();
    expect(once?.slots[1]?.charges).toBe(5);
    const cells = addItem(emptyInventory(8), 'item:cell', 2).inv;
    expect(spendOne(cells, 'item:cell')?.slots[0]?.count).toBe(1);
    expect(spendOne(emptyInventory(8), 'item:cell')).toBeNull();
  });

  it('files letters and tales once each', () => {
    let inv = addLetter(emptyInventory(8), 'doc:sharda-1');
    inv = addLetter(inv, 'doc:sharda-1');
    inv = addTale(addTale(inv, 'tale:01'), 'tale:01');
    expect(inv.letters).toEqual(['doc:sharda-1']);
    expect(inv.tales).toEqual(['tale:01']);
  });
});

describe('combine rules', () => {
  it('oil + diya makes a filled diya, spending a charge of oil and the diya', () => {
    const inv = fill(emptyInventory(8), [
      ['item:oil', 1],
      ['item:diya', 2],
    ]);
    const r = combine(inv, 'item:diya', 'item:oil', RECIPES);
    if (!r.ok) throw new Error(r.reason);
    expect(countOf(r.inv, 'item:diya')).toBe(1);
    expect(countOf(r.inv, 'item:diya-filled')).toBe(1);
    expect(r.inv.slots.find((s) => s?.item === 'item:oil')?.charges).toBe(2);
    expect(r.recipe.makes).toBe('item:diya-filled');
  });

  it('a filled diya can take the slot its diya emptied when the jhola is full', () => {
    const inv = fill(emptyInventory(2), [
      ['item:oil', 1],
      ['item:diya', 1],
    ]);
    const r = combine(inv, 'item:oil', 'item:diya', RECIPES);
    expect(r.ok).toBe(true);
    if (r.ok) expect(countOf(r.inv, 'item:diya-filled')).toBe(1);
  });

  it('refuses with no room for what it makes', () => {
    const inv = fill(emptyInventory(2), [
      ['item:oil', 1],
      ['item:diya', 2],
    ]);
    expect(combine(inv, 'item:oil', 'item:diya', RECIPES)).toEqual({
      ok: false,
      reason: 'no-room',
    });
  });

  it('loads a cell into the torch or the radio', () => {
    let inv = fill(emptyInventory(8), [
      ['item:torch', 1],
      ['item:radio', 1],
      ['item:cell', 2],
    ]);
    const torch = combine(inv, 'item:torch', 'item:cell', RECIPES);
    if (!torch.ok) throw new Error(torch.reason);
    expect(torch.recipe.loads).toBe('torch');
    inv = torch.inv;
    expect(countOf(inv, 'item:cell')).toBe(1);
    expect(countOf(inv, 'item:torch')).toBe(1);
    const radio = combine(inv, 'item:cell', 'item:radio', RECIPES);
    expect(radio.ok && radio.recipe.loads).toBe('radio');
  });

  it('needs both items and a recipe', () => {
    const inv = fill(emptyInventory(8), [['item:cell', 1]]);
    expect(combine(inv, 'item:cell', 'item:torch', RECIPES)).toEqual({
      ok: false,
      reason: 'missing',
    });
    expect(combine(inv, 'item:cell', 'item:nail', RECIPES)).toEqual({
      ok: false,
      reason: 'no-recipe',
    });
  });
});
