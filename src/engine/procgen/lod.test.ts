import { Group } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createLod, selectLod } from './lod';

describe('LOD selection', () => {
  const thresholds = [20, 60];

  it('maps distance bands to levels', () => {
    expect(selectLod(5, thresholds, 0, 0)).toBe(0);
    expect(selectLod(20, thresholds, 0, 0)).toBe(1);
    expect(selectLod(59, thresholds, 0, 0)).toBe(1);
    expect(selectLod(200, thresholds, 0, 0)).toBe(2);
  });

  it('holds the current level inside the hysteresis band', () => {
    expect(selectLod(21, thresholds, 0, 2)).toBe(0);
    expect(selectLod(22, thresholds, 0, 2)).toBe(1);
    expect(selectLod(19, thresholds, 1, 2)).toBe(1);
    expect(selectLod(17.9, thresholds, 1, 2)).toBe(0);
  });

  it('jumps several levels at once and clamps bad current levels', () => {
    expect(selectLod(100, thresholds, 0, 2)).toBe(2);
    expect(selectLod(1, thresholds, 2, 2)).toBe(0);
    expect(selectLod(30, thresholds, 9, 2)).toBe(1);
    expect(selectLod(30, thresholds, -1, 2)).toBe(1);
  });

  it('builds a three LOD with one distance per level', () => {
    const lod = createLod([new Group(), new Group()], [0, 25]);
    expect(lod.levels.map((l) => l.distance)).toEqual([0, 25]);
    expect(() => createLod([new Group()], [0, 1])).toThrow(/one distance per level/);
  });
});
