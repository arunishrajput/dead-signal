import { z } from 'zod';
import { ItemIdSchema } from '../schemas/item.schema';

/**
 * Combining two items (GDD §7.10: oil + diya → a filled diya; a cell into the torch or the
 * radio). Either order. Each item in `spends` gives one charge (or one unit when it has none);
 * the result is an item made (`makes`) or a cell loaded (`loads`).
 */
export const RecipeSchema = z
  .object({
    a: ItemIdSchema,
    b: ItemIdSchema,
    spends: z.array(ItemIdSchema).min(1),
    makes: ItemIdSchema.optional(),
    loads: z.enum(['torch', 'radio']).optional(),
  })
  .refine((r) => (r.makes === undefined) !== (r.loads === undefined), {
    message: 'a recipe makes an item or loads a cell, not both',
  })
  .refine((r) => r.spends.every((id) => id === r.a || id === r.b), {
    message: 'a recipe spends only its own items',
  });
export type Recipe = z.output<typeof RecipeSchema>;

export const RECIPES: readonly Recipe[] = z.array(RecipeSchema).parse([
  { a: 'item:oil', b: 'item:diya', spends: ['item:oil', 'item:diya'], makes: 'item:diya-filled' },
  { a: 'item:cell', b: 'item:torch', spends: ['item:cell'], loads: 'torch' },
  { a: 'item:cell', b: 'item:radio', spends: ['item:cell'], loads: 'radio' },
]);
