import { describe, expect, it } from 'vitest';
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
    remove();
    expect(shelters.covers(2, 1, 2)).toBe(false);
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
});
