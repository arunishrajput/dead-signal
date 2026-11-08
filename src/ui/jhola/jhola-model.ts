import { ITEMS, itemSlug } from '@content/items/items';
import type { ItemDef, ItemId } from '@content/schemas/item.schema';
import { en } from '@content/strings/en';
import type { CombineResult, Inventory } from '@game/items/inventory';
import type { UseOutcome } from '@game/items/inventory-service';

/**
 * The jhola's pure parts (P11.4): what each place shows (in hand, the bag's 8 slots, the pouch),
 * what a slot says to a screen reader, what came of a use or a combine, and moving the focus
 * between things laid out on the cloth.
 */

/** Where a thing is kept (GDD §7.10, §11). */
export type Place = 'hand' | 'bag' | 'pouch';

/** One thing on the cloth: an item (or an empty slot of the bag). */
export type Cell = {
  /** Stable while the jhola is open: `hand:<id>`, `bag:<slot index>`, `pouch:<id>`. */
  readonly key: string;
  readonly place: Place;
  readonly item: ItemId | null;
  readonly count: number;
  readonly charges: number | null;
};

export type JholaCells = {
  readonly hand: readonly Cell[];
  readonly bag: readonly Cell[];
  readonly pouch: readonly Cell[];
};

/** What the inventory shows, place by place (the bag keeps its empty slots). */
export function jholaCells(inv: Inventory): JholaCells {
  return {
    hand: inv.equipment.map((item) => ({
      key: `hand:${item}`,
      place: 'hand',
      item,
      count: 1,
      charges: null,
    })),
    bag: inv.slots.map((s, i) => ({
      key: `bag:${i}`,
      place: 'bag',
      item: s?.item ?? null,
      count: s?.count ?? 0,
      charges: s?.charges ?? null,
    })),
    pouch: inv.pouch.map((item) => ({
      key: `pouch:${item}`,
      place: 'pouch',
      item,
      count: 1,
      charges: null,
    })),
  };
}

/** Every cell in reading order: in hand, the bag, the pouch. */
export function allCells(cells: JholaCells): readonly Cell[] {
  return [...cells.hand, ...cells.bag, ...cells.pouch];
}

/** `{name}`-style holes filled from `vars` (a missing one stays as written). */
export function fill(template: string, vars: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (hole, name: string) =>
    name in vars ? String(vars[name]) : hole,
  );
}

type ItemText = { readonly name: string; readonly description: string };
const ITEM_TEXT = en.items as Readonly<Record<string, ItemText>>;
const CHARGES = en.jhola.charges as Readonly<Record<string, string>>;

export function itemText(id: ItemId): ItemText {
  return ITEM_TEXT[itemSlug(id)] ?? { name: id, description: '' };
}

export function itemDefOf(id: ItemId): ItemDef | null {
  return ITEMS.get(id) ?? null;
}

/** What's left in a charged item: "7 matches left", "enough for 3 lamps". */
export function chargesText(id: ItemId, charges: number): string {
  return fill(CHARGES[itemSlug(id)] ?? CHARGES.default ?? '{n}', { n: charges });
}

/**
 * A cell's name for screen readers: the item, its count and its charges ("Torch cell, 2",
 * "Matchbox, 7 matches left"), where it's kept for the hands and the pouch, or "Empty".
 */
export function cellLabel(cell: Cell): string {
  const S = en.jhola.slot;
  if (!cell.item) return S.empty;
  const name = itemText(cell.item).name;
  if (cell.place === 'hand') return fill(S.inHand, { name });
  if (cell.place === 'pouch') return fill(S.inPouch, { name });
  if (cell.charges !== null) {
    return fill(S.charges, { name, charges: chargesText(cell.item, cell.charges) });
  }
  const stacks = (itemDefOf(cell.item)?.stack ?? 1) > 1;
  return stacks ? fill(S.count, { name, count: cell.count }) : name;
}

/** The detail panel's line about how much there is, and where. */
export function cellDetail(cell: Cell): string {
  const D = en.jhola.detail;
  if (!cell.item) return D.empty;
  if (cell.place === 'hand') return D.inHand;
  if (cell.place === 'pouch') return D.inPouch;
  if (cell.charges !== null) return chargesText(cell.item, cell.charges);
  return fill(D.count, { count: cell.count });
}

/** What came of using `id` (`before`: the inventory as it was, to name what a cell went into). */
export function usedMessage(id: ItemId, outcome: UseOutcome, before: Inventory): string {
  const U = en.jhola.used;
  const name = itemText(id).name.toLowerCase();
  if (!outcome.ok) return fill(en.jhola.failed[outcome.reason], { name, other: '' });
  switch (outcome.use) {
    case 'loadCell':
      // The service loads the torch when it's carried, else the radio.
      return before.equipment.includes('item:torch') ? U.loadCellTorch : U.loadCellRadio;
    case 'none':
      return fill(en.jhola.failed['no-use'], { name });
    default:
      return U[outcome.use];
  }
}

/** What came of combining `a` with `b`. */
export function combineMessage(a: ItemId, b: ItemId, result: CombineResult): string {
  if (!result.ok) {
    return fill(en.jhola.failed[result.reason], {
      name: itemText(a).name.toLowerCase(),
      other: itemText(b).name.toLowerCase(),
    });
  }
  const C = en.jhola.combined;
  const { makes, loads } = result.recipe;
  if (makes) return fill(C.makes, { name: itemText(makes).name.toLowerCase() });
  return loads === 'radio' ? C.loadsRadio : C.loadsTorch;
}

/** A thing's box on screen (CSS px). */
export type Box = {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
};

export type Direction = 'up' | 'down' | 'left' | 'right';

/**
 * Spatial navigation: of `boxes`, the nearest one in `dir` from `from`, or -1. Only boxes wholly
 * past `from`'s middle that way count; nearest by the distance between middles along the
 * direction plus three times the gap across it (zero while the two overlap across: the same row
 * or column wins over a closer one diagonally).
 */
export function nearestInDirection(from: Box, boxes: readonly Box[], dir: Direction): number {
  const horizontal = dir === 'left' || dir === 'right';
  const cx = (from.left + from.right) / 2;
  const cy = (from.top + from.bottom) / 2;
  let best = -1;
  let bestScore = Number.POSITIVE_INFINITY;
  for (let i = 0; i < boxes.length; i++) {
    const b = boxes[i];
    if (!b) continue;
    const bx = (b.left + b.right) / 2;
    const by = (b.top + b.bottom) / 2;
    const along =
      dir === 'right' ? bx - cx : dir === 'left' ? cx - bx : dir === 'down' ? by - cy : cy - by;
    // Wholly past the middle of `from` that way: itself and things alongside don't count, even
    // nudged a few pixels (a lifted selection).
    const ahead =
      dir === 'right'
        ? b.left >= cx
        : dir === 'left'
          ? b.right <= cx
          : dir === 'down'
            ? b.top >= cy
            : b.bottom <= cy;
    if (!ahead) continue;
    const across = horizontal
      ? Math.max(0, b.top - from.bottom, from.top - b.bottom)
      : Math.max(0, b.left - from.right, from.left - b.right);
    const score = along + across * 3;
    if (score < bestScore) {
      bestScore = score;
      best = i;
    }
  }
  return best;
}
