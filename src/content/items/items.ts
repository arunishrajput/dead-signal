import type { ItemDef, ItemId } from '../schemas/item.schema';
import { ItemDefsSchema } from '../schemas/item.schema';

/**
 * Every item (P11.2, GDD §7.2–7.3, §7.6, §7.10). English names and descriptions are in the
 * strings (`en.items`, by slug); `nameHi` is the town's own word for it.
 */
const DEFS: readonly ItemDef[] = ItemDefsSchema.parse([
  // In hand (GDD §11: shown "in hand" in the jhola).
  {
    id: 'item:torch',
    nameHi: 'टॉर्च',
    category: 'equipment',
    stack: 1,
    use: 'equipTorch',
    model: { procedural: 'torch' },
  },
  {
    id: 'item:radio',
    nameHi: 'रेडियो',
    category: 'equipment',
    stack: 1,
    use: 'equipRadio',
    model: { asset: 'mdl/radio-transistor-01' },
  },
  // The jhola's slots (GDD §7.10 stacks: cells 4, matches one box of 10, salt 3 uses, nails 3).
  {
    id: 'item:cell',
    nameHi: 'सेल',
    category: 'consumable',
    stack: 4,
    use: 'loadCell',
    model: { procedural: 'cell' },
  },
  {
    id: 'item:matches',
    nameHi: 'माचिस',
    category: 'consumable',
    stack: 1,
    charges: 10,
    use: 'lightMatch',
    model: { procedural: 'matchbox' },
  },
  {
    id: 'item:diya',
    nameHi: 'दीया',
    category: 'consumable',
    stack: 3,
    model: { asset: 'mdl/diya-01' },
  },
  {
    id: 'item:diya-filled',
    nameHi: 'तेल भरा दीया',
    category: 'consumable',
    stack: 3,
    use: 'placeDiya',
    model: { asset: 'mdl/diya-01' },
  },
  {
    id: 'item:oil',
    nameHi: 'सरसों का तेल',
    category: 'consumable',
    stack: 1,
    charges: 3,
    use: 'fillDiya',
    model: { procedural: 'oil-bottle' },
  },
  {
    id: 'item:salt',
    nameHi: 'नमक',
    category: 'consumable',
    stack: 1,
    charges: 3,
    use: 'pourSalt',
    model: { procedural: 'salt-pouch' },
  },
  {
    id: 'item:nail',
    nameHi: 'लोहे की कील',
    category: 'consumable',
    stack: 3,
    use: 'driveNail',
    model: { procedural: 'nail' },
  },
  // P16.3: fuse wire for the bazaar transformer's blown carrier (Night 1's puzzle).
  {
    id: 'item:fuse-wire',
    nameHi: 'फ़्यूज़ तार',
    category: 'story',
    stack: 1,
    model: { procedural: 'fuse-wire' },
  },
  // P17: Night 4's mashaal (lit at a pyre, GDD §7.6), Night 5's diesel and crank (the generator).
  {
    id: 'item:mashaal',
    nameHi: 'मशाल',
    category: 'story',
    stack: 1,
    model: { procedural: 'mashaal' },
  },
  {
    id: 'item:diesel',
    nameHi: 'डीज़ल',
    category: 'story',
    stack: 1,
    model: { procedural: 'jerrycan' },
  },
  {
    id: 'item:crank-handle',
    nameHi: 'हैंडल',
    category: 'story',
    stack: 1,
    model: { procedural: 'crank' },
  },
  // The pouch.
  {
    id: 'item:key-relay-gate',
    nameHi: 'चाबी',
    category: 'key',
    stack: 1,
    model: { procedural: 'key' },
    unlocks: ['poi:relay-station/door:wicket'],
  },
  {
    id: 'item:key-dhaba-back-room',
    nameHi: 'चाबी',
    category: 'key',
    stack: 1,
    model: { procedural: 'key' },
    unlocks: ['poi:dhaba/door:back-room'],
  },
  {
    id: 'item:payal',
    nameHi: 'पायल',
    category: 'story',
    stack: 1,
    model: { procedural: 'payal' },
    // A name scratched inside the band, facing the anklet's middle (GDD §7.10's example): Kamini's
    // daughter, named to the Vetala in 1979 (P17.1; the lullaby's "Lado").
    details: [
      {
        id: 'inscription',
        at: [0, 0.0019, -0.0318],
        normal: [0, 0, 1],
        withinDeg: 30,
        minZoom: 2,
        flag: 'flag:item.payal-inscription',
        engraving: { text: 'लाडो · १९७९', sizeM: [0.016, 0.0034] },
      },
    ],
  },
]);

export const ITEMS: ReadonlyMap<ItemId, ItemDef> = new Map(DEFS.map((d) => [d.id, d]));

/** Whether `id` names an item (story content names items as plain strings). */
export function isItemId(id: string): id is ItemId {
  // The cast only widens the key Map.has takes; the lookup is the check.
  return ITEMS.has(id as ItemId);
}

/** The item, or throws (content ids are checked by tests; a typo should fail loudly). */
export function itemDef(id: ItemId): ItemDef {
  const def = ITEMS.get(id);
  if (!def) throw new Error(`unknown item ${id}`);
  return def;
}

/** `item:diya-filled` → `diya-filled` (the strings' key). */
export function itemSlug(id: ItemId): string {
  return id.slice('item:'.length);
}
