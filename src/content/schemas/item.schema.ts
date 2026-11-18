import { z } from 'zod';

/** `item:<slug>` (CONVENTIONS §1: namespaced ids). */
export type ItemId = `item:${string}`;

/**
 * Where an item lives (GDD §7.10): `equipment` in hand (the torch, the radio: shown "in hand",
 * never in a slot), `tool` and `consumable` in the jhola's 8 slots, `key` and `story` in the
 * pouch (unlimited). Documents and tales aren't items: the letters folder and the tale register
 * hold their own ids.
 */
export const ITEM_CATEGORIES = ['equipment', 'tool', 'consumable', 'key', 'story'] as const;
export type ItemCategory = (typeof ITEM_CATEGORIES)[number];

/** What using an item from the jhola does (the behaviour's code: P11.3, P11.7, P11.9). */
export const ITEM_USES = [
  'none',
  'equipTorch',
  'equipRadio',
  /** Into the torch or the radio (a combine as well). */
  'loadCell',
  'lightMatch',
  'fillDiya',
  'placeDiya',
  'driveNail',
  'pourSalt',
] as const;
export type ItemUse = (typeof ITEM_USES)[number];

/** Items modelled in code (`game/items/item-models.ts`) rather than from a prop's GLB. */
export const PROCEDURAL_ITEM_MODELS = [
  'torch',
  'cell',
  'matchbox',
  'oil-bottle',
  'salt-pouch',
  'nail',
  'key',
  'payal',
  /** A card of copper fuse wire (P16.3). */
  'fuse-wire',
  /** P17: a jerrycan of diesel, the generator's crank handle, an unlit mashaal (Night 4–5). */
  'jerrycan',
  'crank',
  'mashaal',
  /** A folded sheet: a paper lying in the world to read (P11.6), not an item. */
  'paper',
] as const;
export type ProceduralItemModel = (typeof PROCEDURAL_ITEM_MODELS)[number];

const V3 = z.tuple([z.number(), z.number(), z.number()]);

/**
 * A hidden detail on an item (P11.5, GDD §7.10: "the back of a photo, a date engraved inside a
 * payal"): found by turning the item until `normal` faces the eye within `withinDeg`, zoomed in to
 * at least `minZoom`, held for the examine tuning's dwell. Finding it sets `flag`. `engraving`
 * draws text on the model there (examine only), `sizeM` its plate.
 */
export const ItemDetailSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  /** Model space, metres (the model rests on y = 0). */
  at: V3,
  normal: V3,
  withinDeg: z.number().positive().max(90).default(25),
  minZoom: z.number().min(1).default(1.8),
  flag: z.string().regex(/^flag:[a-z0-9.-]+$/),
  engraving: z
    .object({
      text: z.string().min(1),
      sizeM: z.tuple([z.number().positive(), z.number().positive()]),
      /** CSS colour of the scratches. */
      ink: z.string().default('#2b2a26'),
    })
    .optional(),
});
export type ItemDetail = z.output<typeof ItemDetailSchema>;

export const ItemIdSchema = z
  .string()
  .regex(/^item:[a-z0-9]+(-[a-z0-9]+)*$/, 'item ids are item:<kebab-slug>')
  .transform((s) => s as ItemId);

export const ItemDefSchema = z
  .object({
    id: ItemIdSchema,
    /**
     * Its name in Devanagari, shown under the English one (GDD §14: the town's own words). Not a
     * translation table: the English name and description are in the strings (`en.items`).
     */
    nameHi: z.string().min(1),
    category: z.enum(ITEM_CATEGORIES),
    /** How many share a slot (GDD §7.10: cells 4, nails 3); 1 for equipment, keys and story. */
    stack: z.number().int().min(1).max(20),
    /** Uses within one (a matchbox's 10 sticks, a salt pouch's 3 lines); absent: used up whole. */
    charges: z.number().int().min(2).max(50).optional(),
    use: z.enum(ITEM_USES).default('none'),
    /** What draws it (icons, examine, pickups, placing): a prop's GLB or a coded model. */
    model: z.union([
      z.object({ asset: z.string().regex(/^mdl\//), scale: z.number().positive().default(1) }),
      z.object({ procedural: z.enum(PROCEDURAL_ITEM_MODELS) }),
    ]),
    /** A key's doors and containers (EntityIds). */
    unlocks: z.array(z.string().min(1)).default([]),
    /** Hidden details the examine view can find (P11.5). */
    details: z.array(ItemDetailSchema).default([]),
  })
  .refine((d) => d.category === 'tool' || d.category === 'consumable' || d.stack === 1, {
    message: 'equipment, keys and story items take one slot each (stack 1)',
  })
  .refine((d) => d.unlocks.length === 0 || d.category === 'key', {
    message: 'only keys unlock',
  })
  .refine((d) => d.charges === undefined || d.stack === 1, {
    message: 'an item with charges takes a slot of its own (stack 1)',
  });
export type ItemDef = z.output<typeof ItemDefSchema>;

export const ItemDefsSchema = z.array(ItemDefSchema).superRefine((defs, ctx) => {
  const seen = new Set<string>();
  for (const d of defs) {
    if (seen.has(d.id)) ctx.addIssue({ code: 'custom', message: `duplicate item ${d.id}` });
    seen.add(d.id);
  }
});
