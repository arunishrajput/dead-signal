import { Bone, BufferAttribute, BufferGeometry, Group, Skeleton, SkinnedMesh } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { mergeIndexed, mergeSkinnedSiblings } from './merge-skinned';

function quad(x: number, share: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([x, 0, 0, x + 1, 0, 0, x, 1, 0]), 3),
  );
  // A normalized 16-bit share, as the asset build writes it.
  const s = Math.round(share * 65535);
  g.setAttribute('_share', new BufferAttribute(new Uint16Array([s, s, s]), 1, true));
  g.setIndex([0, 1, 2]);
  return g;
}

describe('mergeIndexed', () => {
  it('concatenates attributes and offsets the second index', () => {
    const m = mergeIndexed([quad(0, 0), quad(5, 1)]);
    expect(m.getAttribute('position').count).toBe(6);
    expect(m.getAttribute('position').getX(3)).toBe(5);
    expect(Array.from(m.getIndex()?.array ?? [])).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('keeps a normalized attribute normalized and its values', () => {
    const share = mergeIndexed([quad(0, 0.35), quad(5, 1)]).getAttribute('_share');
    expect(share.normalized).toBe(true);
    expect(share.array).toBeInstanceOf(Uint16Array);
    expect(share.getX(0)).toBeCloseTo(0.35, 4);
    expect(share.getX(5)).toBeCloseTo(1, 4);
  });

  it('refuses primitives whose attributes differ', () => {
    const b = quad(5, 1);
    b.deleteAttribute('_share');
    expect(() => mergeIndexed([quad(0, 0), b])).toThrow(/_share/);
  });
});

describe('mergeSkinnedSiblings', () => {
  it('merges siblings bound to one skeleton into one mesh', () => {
    const root = new Group();
    const bone = new Bone();
    root.add(bone);
    const skeleton = new Skeleton([bone]);
    const parent = new Group();
    root.add(parent);
    const a = new SkinnedMesh(quad(0, 0));
    const b = new SkinnedMesh(quad(5, 1));
    parent.add(a, b);
    a.bind(skeleton);
    b.bind(skeleton);
    const meshes = mergeSkinnedSiblings(root);
    expect(meshes).toEqual([a]);
    expect(parent.children).toEqual([a]);
    expect(a.geometry.getAttribute('position').count).toBe(6);
  });

  it('shares the merged geometry between clones of a model', () => {
    const make = (ga: BufferGeometry, gb: BufferGeometry) => {
      const root = new Group();
      const bone = new Bone();
      const skeleton = new Skeleton([bone]);
      const a = new SkinnedMesh(ga);
      const b = new SkinnedMesh(gb);
      root.add(bone, a, b);
      a.bind(skeleton);
      b.bind(skeleton);
      return mergeSkinnedSiblings(root)[0];
    };
    const ga = quad(0, 0);
    const gb = quad(5, 1);
    expect(make(ga, gb)?.geometry).toBe(make(ga, gb)?.geometry);
  });
});
