import { UNDERGROWTH_TUNING } from '@content/tuning/undergrowth';
import { buildPlant } from '@engine/procgen';
import { describe, expect, it } from 'vitest';

/** ASSETS §5: bushes ≤ 1.5k triangles. */
const BUDGET = 1500;

describe('buildPlant', () => {
  for (const [id, kind] of Object.entries(UNDERGROWTH_TUNING.kinds)) {
    if (kind.kind !== 'plant') continue;
    it(`builds ${id} within budget, LOD1 lighter, deterministic`, () => {
      const lod0 = buildPlant(kind.recipe, 0, id);
      const lod1 = buildPlant(kind.recipe, 1, id);
      expect(lod0.triangles).toBeLessThanOrEqual(BUDGET);
      expect(lod1.triangles).toBeLessThan(lod0.triangles);
      expect(buildPlant(kind.recipe, 0, id)).toEqual(lod0);
      expect(lod0.heightM).toBeGreaterThan(0.2);
      expect(lod0.radiusM).toBeGreaterThan(0.3);
      // Every vertex on or above the ground (y ≥ 0), sway from the root (0) to the tips (1).
      const { positions, sway, uvs } = lod0.foliage;
      for (let v = 0; v < positions.length / 3; v++) {
        expect(positions[v * 3 + 1]).toBeGreaterThanOrEqual(-1e-6);
        expect(sway[v]).toBeGreaterThanOrEqual(0);
        expect(sway[v]).toBeLessThanOrEqual(1);
        // UVs stay inside the kind's atlas cell.
        const cell = kind.recipe.atlasCell / kind.recipe.atlasCells;
        expect(uvs[v * 2]).toBeGreaterThanOrEqual(cell - 1e-6);
        expect(uvs[v * 2]).toBeLessThanOrEqual(cell + 1 / kind.recipe.atlasCells + 1e-6);
      }
      expect(Math.max(...sway)).toBeGreaterThan(0.95);
    });
  }
});
