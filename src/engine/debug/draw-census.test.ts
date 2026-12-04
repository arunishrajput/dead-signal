import { describe, expect, it } from 'vitest';
import { createDrawCensus } from './draw-census';

describe('createDrawCensus', () => {
  const view = { name: '', type: 'PerspectiveCamera' };
  const cascade = { name: '', type: 'OrthographicCamera' };
  const torch = { name: '', type: 'PerspectiveCamera' };
  const leaf = { name: 'poi:bazaar:door-leaf', type: 'Mesh' };
  const wood = { name: 'kit:wood', type: 'MeshStandardNodeMaterial' };

  it('averages draws per frame by pass, object and material', () => {
    const census = createDrawCensus(view);
    for (let frame = 0; frame < 2; frame++) {
      census.add(leaf, wood, view, false);
      census.add(leaf, wood, cascade, false);
      census.add(leaf, wood, torch, false);
      census.add({ name: '', type: 'QuadMesh' }, { name: '', type: 'NodeMaterial' }, cascade, true);
    }
    const { rows, byPass, total } = census.result(2);
    expect(rows).toContainEqual({
      pass: 'view',
      object: 'poi:bazaar:door-leaf',
      material: 'kit:wood',
      draws: 1,
    });
    // Shadow cameras are numbered as first seen; post passes stay apart from the scene's total.
    expect(byPass).toEqual({
      view: 1,
      'OrthographicCamera#1': 1,
      'PerspectiveCamera#2': 1,
      post: 1,
    });
    expect(total).toBe(3);
  });

  it('names an unnamed object or material by its type', () => {
    const census = createDrawCensus(view);
    census.add(
      { name: '', type: 'InstancedMesh' },
      { name: '', type: 'SpriteNodeMaterial' },
      view,
      false,
    );
    expect(census.result(1).rows[0]).toMatchObject({
      object: 'InstancedMesh',
      material: 'SpriteNodeMaterial',
    });
  });
});
