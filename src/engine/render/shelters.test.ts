import { describe, expect, it } from 'vitest';
import type { ShelterBox } from './shelters';
import { createShelterNodes, createShelters } from './shelters';

describe('createShelters', () => {
  it('covers what lies over a shelter’s footprint and below its roof', () => {
    const shelters = createShelters();
    const remove = shelters.add({ min: [0, 0, 0], max: [4, 3, 4] });
    expect(shelters.covers(2, 1, 2)).toBe(true);
    expect(shelters.covers(2, -5, 2)).toBe(true); // a cellar under the room
    expect(shelters.covers(2, 3.5, 2)).toBe(false); // above the roof
    expect(shelters.covers(5, 1, 2)).toBe(false);
    expect(shelters.count).toBe(1);
    const v = shelters.version;
    remove();
    expect(shelters.covers(2, 1, 2)).toBe(false);
    expect(shelters.version).toBe(v + 1);
    remove();
    expect(shelters.version).toBe(v + 1);
  });

  it('picks the nearest within range, nearest first, keeping at most the maximum', () => {
    const shelters = createShelters();
    const far = { min: [30, 0, 0], max: [34, 3, 4] } as const;
    const mid = { min: [10, 0, 0], max: [14, 3, 4] } as const;
    const here = { min: [0, 0, 0], max: [4, 3, 4] } as const;
    const gone = { min: [200, 0, 0], max: [204, 3, 4] } as const;
    // Registered farthest first: the old packing kept these and left the near roof out.
    for (const b of [far, gone, mid, here]) shelters.add(b);
    const out: ShelterBox[] = [];
    expect(shelters.nearest(2, 2, 40, out, 8)).toBe(3);
    expect(out.slice(0, 3)).toEqual([here, mid, far]);
    expect(shelters.nearest(2, 2, 40, out, 2)).toBe(2);
    expect(out.slice(0, 2)).toEqual([here, mid]);
    expect(shelters.nearest(2, 2, 40, out, 0)).toBe(0);
    // Range is per axis to the footprint: 26 m off in x is in, 27 m out of 25.
    expect(shelters.nearest(4, 2, 26, out, 8)).toBe(3);
    expect(shelters.nearest(4, 2, 25, out, 8)).toBe(2);
  });
});

describe('createShelterNodes', () => {
  it('packs the shelters near the camera, up to the maximum', () => {
    const shelters = createShelters();
    shelters.add({ min: [0, 0, 0], max: [4, 3, 4] });
    shelters.add({ min: [10, 0, 0], max: [14, 3, 4] });
    shelters.add({ min: [200, 0, 0], max: [204, 3, 4] });
    const nodes = createShelterNodes(shelters, { max: 4, rangeM: 40 });
    nodes.pack(2, 2);
    expect(nodes.count.value).toBe(2);
    nodes.pack(190, 2);
    expect(nodes.count.value).toBe(1);
    const capped = createShelterNodes(shelters, { max: 1, rangeM: 1000 });
    capped.pack(0, 0);
    expect(capped.count.value).toBe(1);
  });

  it('packs the nearest when more are in range than fit (not the first registered)', () => {
    const shelters = createShelters();
    const spy: ShelterBox[] = [];
    for (let i = 20; i >= 0; i--) {
      const box = { min: [i * 2, 0, 0], max: [i * 2 + 1, 3, 1] } as const;
      shelters.add(box);
      if (i < 4) spy.push(box);
    }
    const nodes = createShelterNodes(shelters, { max: 4, rangeM: 100 });
    nodes.pack(0.5, 0.5);
    expect(nodes.count.value).toBe(4);
    // What it packs is `nearest`'s pick: the four at x 0, 2, 4 and 6, though registered last.
    const out: ShelterBox[] = [];
    expect(shelters.nearest(0.5, 0.5, 100, out, 4)).toBe(4);
    expect(out).toEqual(spy.reverse());
  });
});
