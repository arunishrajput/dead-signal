import { KIT } from '@content/buildings/kit';
import { KIT_SLOTS } from '@content/schemas/kit.schema';
import { uniform } from 'three/tsl';
import { describe, expect, it, vi } from 'vitest';
import { createKitMaterials, kitTextureIds } from './kit-materials';

describe('createKitMaterials', () => {
  it('names only the texture sets the brief allows', () => {
    const allowed = [
      'tex/limewash-blue-01',
      'tex/plaster-white-01',
      'tex/brick-01',
      'tex/slate-01',
      // P18.7: dry-stone walls (the haveli, the baoli).
      'tex/stone-wall-01',
      'tex/tin-rusted-01',
      'tex/planks-01',
      'tex/rock-01',
      'tex/asphalt-01',
    ];
    const ids = kitTextureIds(KIT.looks);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) expect(allowed).toContain(id);
  });

  it('builds one node material per slot, wet or dry, before textures load', () => {
    for (const wetness of [null, uniform(0.5)]) {
      const kit = createKitMaterials({ textures: new Map(), wetness });
      expect(Object.keys(kit.materials).sort()).toEqual([...KIT_SLOTS].sort());
      for (const slot of KIT_SLOTS) {
        const m = kit.materials[slot];
        expect(m.isNodeMaterial).toBe(true);
        expect(m.name).toBe(`kit:${slot}`);
        expect(m.colorNode).not.toBeNull();
        expect(m.roughnessNode).not.toBeNull();
        // The shared shell set never discards.
        expect(m.maskNode).toBeNull();
      }
      const spies = KIT_SLOTS.map((slot) => vi.spyOn(kit.materials[slot], 'dispose'));
      kit.dispose();
      for (const spy of spies) expect(spy).toHaveBeenCalledOnce();
    }
  });

  it('makes a faded set that dissolves by each mesh’s userData.fade', () => {
    const kit = createKitMaterials({ textures: new Map(), wetness: null, fade: true });
    for (const slot of KIT_SLOTS) {
      const m = kit.materials[slot];
      expect(m.name).toBe(`kit:${slot} (faded)`);
      expect(m.maskNode).not.toBeNull();
    }
    kit.dispose();
  });
});
