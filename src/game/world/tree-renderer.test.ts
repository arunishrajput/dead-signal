import { TREE_TUNING } from '@content/tuning/trees';
import { buildTree, SCATTER_STRIDE } from '@engine/procgen';
import { MeshBasicNodeMaterial, PerspectiveCamera } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import type { TreeDistances, TreeSet } from './tree-renderer';
import { createTreeRenderer } from './tree-renderer';

const species = TREE_TUNING.species.pine;
const lods = [buildTree(species.recipe, 0, 'p0'), buildTree(species.recipe, 1, 'p0')] as const;
const m = new MeshBasicNodeMaterial();
const SET: TreeSet = {
  id: 'pine',
  species,
  models: [lods],
  bark: [m, m],
  foliage: [m, m],
  foliageDepth: [m, m],
  impostor: m,
};
const DISTANCES: TreeDistances = {
  lod0M: 30,
  lod1M: 100,
  models: 2,
  fadeM: 3,
  density: 1,
  thin: { fromM: 1000, toM: 2000, keep: 1 },
};

/** Trees on a line along −z (ahead of a camera at the origin looking down −z), every 5 m. */
function line(count: number, rank = (i: number) => i / count): Float32Array {
  const data = new Float32Array(count * SCATTER_STRIDE);
  for (let i = 0; i < count; i++) {
    data.set([0, 0, -(i + 1) * 5, 0, 1, 0, 0, rank(i)], i * SCATTER_STRIDE);
  }
  return data;
}

function camera(yawDeg = 0): PerspectiveCamera {
  const c = new PerspectiveCamera(75, 1.5, 0.1, 1000);
  c.position.set(0, 1.6, 0);
  c.rotation.set(0, (yawDeg * Math.PI) / 180, 0);
  c.updateMatrixWorld();
  return c;
}

describe('createTreeRenderer', () => {
  it('puts trees in LOD0, LOD1 or impostors by distance, overlapping round each switch', () => {
    const trees = createTreeRenderer([SET], DISTANCES);
    // 60 trees from 5 m to 300 m ahead.
    trees.setChunk(0, -400, -400, 800, { pine: line(60) });
    trees.update(camera());
    const s = trees.stats();
    // LOD0 to 30 + 3 + margin 3 (36 m: 7 trees), LOD1 from 24 m to 106 m, impostors past 86 m.
    expect(s.lod0).toBe(7);
    expect(s.lod1).toBe(17);
    expect(s.impostors).toBe(60 - 17);
    trees.dispose();
  });

  it('draws only the first model of a species when the tier asks for fewer', () => {
    const two: TreeSet = { ...SET, models: [lods, lods] };
    const visible = (models: number): [number, number] => {
      const trees = createTreeRenderer([two], { ...DISTANCES, models });
      trees.setChunk(0, -400, -400, 800, { pine: line(60, (i) => (i * 0.37) % 1) });
      trees.update(camera());
      const shown = trees.group.children.filter((o) => o.visible).length;
      const total = trees.stats().lod0 + trees.stats().lod1;
      trees.dispose();
      return [shown, total];
    };
    const [shownBoth, both] = visible(2);
    const [shownOne, one] = visible(1);
    // Same trees, in half the buckets (the impostor bucket is one either way).
    expect(one).toBe(both);
    expect(shownOne).toBeLessThan(shownBoth);
  });

  it('culls near trees outside the view, keeps every impostor', () => {
    const trees = createTreeRenderer([SET], DISTANCES);
    trees.setChunk(0, -400, -400, 800, { pine: line(60) });
    // Looking the other way (+z): the line is behind.
    trees.update(camera(180));
    const s = trees.stats();
    // Only the nearest tree, 5 m behind: its culling sphere (the whole tree) reaches past us.
    expect(s.lod0).toBe(1);
    expect(s.lod1).toBe(0);
    expect(s.impostors).toBe(43);
    trees.dispose();
  });

  it('draws a rank prefix at lower densities, and thins far impostors', () => {
    const trees = createTreeRenderer([SET], { ...DISTANCES, density: 0.5 });
    // Ranks ascending along the line: density 0.5 keeps the first 30.
    trees.setChunk(0, -400, -400, 800, { pine: line(60) });
    trees.update(camera());
    let s = trees.stats();
    expect(s.lod0 + s.lod1 + s.impostors).toBeLessThan(7 + 17 + 43);
    expect(s.impostors).toBe(30 - 17);

    trees.setDistances({ ...DISTANCES, thin: { fromM: 100, toM: 200, keep: 0 } });
    trees.setChunk(0, -400, -400, 800, { pine: line(60, () => 0.6) });
    trees.update(camera());
    s = trees.stats();
    // Rank 0.6 survives while density × (1 − f) > 0.6, f = (d − 100) / 100: below 140 m. The
    // impostor bucket starts at 86 m: the trees at 90…135 m.
    expect(s.impostors).toBe(10);
    trees.dispose();
  });

  it('drops a chunk', () => {
    const trees = createTreeRenderer([SET], DISTANCES);
    trees.setChunk(3, -400, -400, 800, { pine: line(10) });
    trees.update(camera());
    expect(trees.stats().chunks).toBe(1);
    trees.setChunk(3, 0, 0, 0, null);
    trees.update(camera());
    expect(trees.stats()).toEqual({ lod0: 0, lod1: 0, impostors: 0, chunks: 0 });
    trees.dispose();
  });
});
