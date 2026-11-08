import { RECIPES } from '@content/items/recipes';
import { addItem, combine, emptyInventory } from '@game/items/inventory';
import { describe, expect, it } from 'vitest';
import type { Box } from './jhola-model';
import {
  allCells,
  cellDetail,
  cellLabel,
  combineMessage,
  fill,
  jholaCells,
  nearestInDirection,
  usedMessage,
} from './jhola-model';

const carrying = () => {
  let inv = emptyInventory(8);
  for (const [id, n] of [
    ['item:torch', 1],
    ['item:radio', 1],
    ['item:cell', 2],
    ['item:matches', 1],
    ['item:nail', 1],
    ['item:payal', 1],
  ] as const) {
    inv = addItem(inv, id, n).inv;
  }
  return inv;
};

describe('jhola cells', () => {
  it('lays out the hands, all eight slots of the bag and the pouch', () => {
    const cells = jholaCells(carrying());
    expect(cells.hand.map((c) => c.key)).toEqual(['hand:item:torch', 'hand:item:radio']);
    expect(cells.bag).toHaveLength(8);
    expect(cells.bag[0]).toMatchObject({ key: 'bag:0', item: 'item:cell', count: 2 });
    expect(cells.bag[1]).toMatchObject({ item: 'item:matches', charges: 10 });
    expect(cells.bag[7]).toMatchObject({ key: 'bag:7', item: null, count: 0 });
    expect(cells.pouch.map((c) => c.key)).toEqual(['pouch:item:payal']);
    expect(allCells(cells)).toHaveLength(11);
  });

  it('labels each cell with its item, count and charges', () => {
    const cells = jholaCells(carrying());
    expect(cellLabel(cells.bag[0] as never)).toBe('Torch cell, 2');
    expect(cellLabel(cells.bag[1] as never)).toBe('Matchbox, 10 matches left');
    // A nail stacks (to 3): its count is said even when it's one.
    expect(cellLabel(cells.bag[2] as never)).toBe('Iron nail, 1');
    expect(cellLabel(cells.bag[7] as never)).toBe('Empty');
    expect(cellLabel(cells.hand[0] as never)).toBe('Torch, in hand');
    expect(cellLabel(cells.pouch[0] as never)).toBe('Payal, in the pouch');
  });

  it('says how much there is in the detail panel', () => {
    const cells = jholaCells(carrying());
    expect(cellDetail(cells.bag[0] as never)).toBe('2 in the jhola');
    expect(cellDetail(cells.bag[1] as never)).toBe('10 matches left');
    expect(cellDetail(cells.hand[1] as never)).toBe('In hand');
  });

  it('fills holes and leaves unknown ones', () => {
    expect(fill('{a} and {b}', { a: 1 })).toBe('1 and {b}');
  });
});

describe('jhola messages', () => {
  it('names where a cell went', () => {
    const inv = carrying();
    expect(usedMessage('item:cell', { ok: true, use: 'loadCell' }, inv)).toBe(
      'A fresh cell in the torch.',
    );
    const noTorch = { ...inv, equipment: ['item:radio' as const] };
    expect(usedMessage('item:cell', { ok: true, use: 'loadCell' }, noTorch)).toBe(
      'A fresh cell in the radio.',
    );
  });

  it('says why a use failed', () => {
    const inv = carrying();
    expect(usedMessage('item:payal', { ok: false, reason: 'no-use' }, inv)).toBe(
      'There’s nothing to do with the payal on its own.',
    );
    expect(usedMessage('item:oil', { ok: false, reason: 'no-target' }, inv)).toBe(
      'There’s nothing to use the mustard oil on.',
    );
  });

  it('says what a combine made, or why it failed', () => {
    let inv = carrying();
    inv = addItem(inv, 'item:oil').inv;
    inv = addItem(inv, 'item:diya').inv;
    expect(
      combineMessage('item:oil', 'item:diya', combine(inv, 'item:oil', 'item:diya', RECIPES)),
    ).toBe('You made: diya, filled.');
    expect(
      combineMessage('item:cell', 'item:radio', combine(inv, 'item:cell', 'item:radio', RECIPES)),
    ).toBe('A fresh cell in the radio.');
    expect(
      combineMessage('item:nail', 'item:payal', combine(inv, 'item:nail', 'item:payal', RECIPES)),
    ).toBe('The iron nail and the payal don’t go together.');
  });
});

describe('spatial navigation', () => {
  const box = (left: number, top: number, w = 10, h = 10): Box => ({
    left,
    top,
    right: left + w,
    bottom: top + h,
  });
  // Two rows of three, and a button lower down to the right.
  const grid = [
    box(0, 0),
    box(20, 0),
    box(40, 0),
    box(0, 20),
    box(20, 20),
    box(40, 20),
    box(70, 40),
  ];

  it('moves along a row and down a column', () => {
    expect(nearestInDirection(box(0, 0), grid, 'right')).toBe(1);
    expect(nearestInDirection(box(20, 0), grid, 'down')).toBe(4);
    expect(nearestInDirection(box(20, 20), grid, 'up')).toBe(1);
    expect(nearestInDirection(box(20, 20), grid, 'left')).toBe(3);
  });

  it('prefers the same row over a nearer thing diagonally', () => {
    const boxes = [box(15, 25), box(40, 0)];
    expect(nearestInDirection(box(0, 0), boxes, 'right')).toBe(1);
  });

  it('ignores neighbours along the row when the selection is lifted a little', () => {
    const lifted = box(20, -3);
    expect(nearestInDirection(lifted, grid, 'down')).toBe(4);
    expect(nearestInDirection(lifted, grid, 'up')).toBe(-1);
  });

  it('reaches what lies off the grid, and nothing past the edge', () => {
    expect(nearestInDirection(box(40, 20), grid, 'right')).toBe(6);
    expect(nearestInDirection(box(70, 40), grid, 'right')).toBe(-1);
    expect(nearestInDirection(box(0, 0), grid, 'up')).toBe(-1);
  });
});
