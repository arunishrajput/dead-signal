import { ITEMS, itemDef, itemSlug } from '@content/items/items';
import { ItemDefSchema, PROCEDURAL_ITEM_MODELS } from '@content/schemas/item.schema';
import { en } from '@content/strings/en';
import { ASSETS } from '@generated/assets';
import { Box3, Mesh } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { buildProceduralItem } from './item-models';

describe('item definitions', () => {
  it('has English strings for every item and a Devanagari name', () => {
    for (const def of ITEMS.values()) {
      const strings = (en.items as Record<string, { name: string; description: string }>)[
        itemSlug(def.id)
      ];
      expect(strings?.name, def.id).toBeTruthy();
      expect(strings?.description, def.id).toBeTruthy();
      expect(def.nameHi).toMatch(/[ऀ-ॿ]/);
    }
    // No strings for items that don't exist.
    for (const slug of Object.keys(en.items)) expect(ITEMS.has(`item:${slug}`), slug).toBe(true);
  });

  it('draws every item from a model that exists', () => {
    for (const def of ITEMS.values()) {
      if ('asset' in def.model) {
        expect(def.model.asset in ASSETS, def.id).toBe(true);
        expect(ASSETS[def.model.asset as keyof typeof ASSETS].type).toBe('model');
      }
    }
  });

  it('follows GDD §7.10: stacks, charges and where items live', () => {
    expect(itemDef('item:cell').stack).toBe(4);
    expect(itemDef('item:nail').stack).toBe(3);
    expect(itemDef('item:matches').charges).toBe(10);
    expect(itemDef('item:salt').charges).toBe(3);
    expect(itemDef('item:torch').category).toBe('equipment');
    expect(itemDef('item:radio').category).toBe('equipment');
    expect(itemDef('item:key-dhaba-back-room').unlocks).toEqual(['poi:dhaba/door:back-room']);
  });

  it('rejects malformed items', () => {
    const base = { nameHi: 'सेल', category: 'consumable', stack: 2, model: { procedural: 'cell' } };
    expect(ItemDefSchema.safeParse({ ...base, id: 'cell' }).success).toBe(false);
    expect(ItemDefSchema.safeParse({ ...base, id: 'item:Cell' }).success).toBe(false);
    expect(ItemDefSchema.safeParse({ ...base, id: 'item:cell' }).success).toBe(true);
    // A key stacks one to a slot; only keys unlock.
    expect(ItemDefSchema.safeParse({ ...base, id: 'item:k', category: 'key' }).success).toBe(false);
    expect(
      ItemDefSchema.safeParse({ ...base, id: 'item:c', unlocks: ['poi:x/door:y'] }).success,
    ).toBe(false);
    expect(() => itemDef('item:nothing')).toThrow(/unknown item/);
  });
});

/** The few things carried in hand that aren't hand-sized (P17: a jerrycan, a crank, a mashaal), m. */
const LONGEST: Partial<Record<(typeof PROCEDURAL_ITEM_MODELS)[number], number>> = {
  jerrycan: 0.55,
  crank: 0.55,
  mashaal: 0.8,
};

describe('procedural item models', () => {
  it.each(PROCEDURAL_ITEM_MODELS)('%s: hand-sized, resting on y = 0, lit meshes', (kind) => {
    const model = buildProceduralItem(kind);
    model.object.updateMatrixWorld(true);
    const box = new Box3().setFromObject(model.object);
    expect(box.min.y).toBeGreaterThan(-0.002);
    expect(box.min.y).toBeLessThan(0.002);
    const size = box.max.clone().sub(box.min);
    expect(Math.max(size.x, size.y, size.z)).toBeLessThan(LONGEST[kind] ?? 0.3);
    expect(Math.max(size.x, size.y, size.z)).toBeGreaterThan(0.01);
    let meshes = 0;
    model.object.traverse((o) => {
      if (o instanceof Mesh) {
        meshes += 1;
        expect(o.geometry.hasAttribute('normal')).toBe(true);
      }
    });
    expect(meshes).toBeGreaterThan(0);
    model.dispose();
  });

  it('share one material, freed with the last model (P16.8: one program for every pickup)', () => {
    const material = (m: { object: { children: unknown[] } }) =>
      (m.object.children[0] as Mesh).material as {
        addEventListener(t: string, f: () => void): void;
      };
    const a = buildProceduralItem('paper');
    const b = buildProceduralItem('fuse-wire');
    expect(material(a)).toBe(material(b));
    let disposed = 0;
    material(a).addEventListener('dispose', () => {
      disposed += 1;
    });
    a.dispose();
    a.dispose();
    expect(disposed).toBe(0);
    b.dispose();
    expect(disposed).toBe(1);
    const c = buildProceduralItem('paper');
    expect(material(c)).not.toBe(material(a));
    c.dispose();
  });
});
