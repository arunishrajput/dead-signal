import { TREE_TUNING } from '@content/tuning/trees';
import { buildTree } from '@engine/procgen';
import { QUALITY_PRESETS, QUALITY_TIERS } from '@engine/render/quality';
import { describe, expect, it } from 'vitest';

const BUDGET = [8000, 2000] as const;

describe('buildTree', () => {
  for (const [name, species] of Object.entries(TREE_TUNING.species)) {
    it(`builds ${name} within the tree budgets (ASSETS §5) at both LODs`, () => {
      for (const lod of [0, 1] as const) {
        const tree = buildTree(species.recipe, lod, `${name}-0`);
        expect(tree.triangles, `${name} LOD${lod}`).toBeLessThanOrEqual(BUDGET[lod]);
        expect(tree.foliage.indices.length / 3).toBeGreaterThan(10);
        expect(tree.heightM).toBe(species.recipe.heightM);
      }
      const lod0 = buildTree(species.recipe, 0, `${name}-0`);
      const lod1 = buildTree(species.recipe, 1, `${name}-0`);
      expect(lod1.triangles).toBeLessThan(lod0.triangles / 2);
    });
  }

  it('is deterministic per seed, and seeds differ', () => {
    const recipe = TREE_TUNING.species.deodar.recipe;
    expect(buildTree(recipe, 0, 'a')).toEqual(buildTree(recipe, 0, 'a'));
    expect(buildTree(recipe, 0, 'a').foliage.positions).not.toEqual(
      buildTree(recipe, 0, 'b').foliage.positions,
    );
  });

  it('stands on its root, inside its height and crown, with sway weights in [0, 1]', () => {
    const tree = buildTree(TREE_TUNING.species.oak.recipe, 0, 'oak-0');
    for (const part of [tree.bark, tree.foliage]) {
      for (let v = 0; v < part.positions.length / 3; v++) {
        const x = part.positions[v * 3] ?? 0;
        const y = part.positions[v * 3 + 1] ?? 0;
        const z = part.positions[v * 3 + 2] ?? 0;
        expect(y).toBeGreaterThanOrEqual(-0.4);
        expect(y).toBeLessThan(tree.heightM * 1.3);
        expect(Math.hypot(x, z)).toBeLessThanOrEqual(tree.crownRadiusM + 2);
        const w = part.sway[v] ?? -1;
        expect(w).toBeGreaterThanOrEqual(0);
        expect(w).toBeLessThanOrEqual(1);
        const n = Math.hypot(
          part.normals[v * 3] ?? 0,
          part.normals[v * 3 + 1] ?? 0,
          part.normals[v * 3 + 2] ?? 0,
        );
        expect(n).toBeCloseTo(1, 4);
      }
    }
    // The trunk's foot doesn't sway; card tips do.
    expect(tree.bark.sway[0]).toBe(0);
    expect(Math.max(...tree.foliage.sway)).toBe(1);
    expect(tree.crownRadiusM).toBeGreaterThan(3);
  });
});

describe('tree shadows per tier', () => {
  it('fit LOD0 (the shadow casters) inside the cascades vegetation casts into', () => {
    for (const tier of QUALITY_TIERS) {
      const s = QUALITY_PRESETS[tier].shadows;
      if (!s.vegetation) continue;
      const reach = s.sunDistanceM * (s.sunSplits[s.vegetationCascades - 1] ?? 0);
      expect(reach, tier).toBeGreaterThanOrEqual(TREE_TUNING.lods[tier].lod0M + TREE_TUNING.fadeM);
    }
  });
});
