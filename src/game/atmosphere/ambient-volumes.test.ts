import { describe, expect, it } from 'vitest';
import type { AmbientVolume } from './ambient-volumes';
import { createAmbientVolumes, volumeWeight } from './ambient-volumes';

const ROOM: AmbientVolume = {
  min: [0, 0, 0],
  max: [10, 3, 6],
  ambient: 0.2,
  environment: 0.1,
  fadeM: 1,
};
const out = () => ({ ambient: 0, environment: 0 });

describe('ambient volumes', () => {
  it('weighs a point by how deep inside the box it is', () => {
    expect(volumeWeight(ROOM, -0.1, 1, 3)).toBe(0);
    expect(volumeWeight(ROOM, 0, 1, 3)).toBe(0);
    expect(volumeWeight(ROOM, 0.5, 1.5, 3)).toBeCloseTo(0.5, 9);
    expect(volumeWeight(ROOM, 5, 1.5, 3)).toBe(1);
    // The ceiling counts as a wall.
    expect(volumeWeight(ROOM, 5, 2.75, 3)).toBeCloseTo(0.25, 9);
  });

  it('leaves the outdoors untouched and dims the inside, fading at the walls', () => {
    const volumes = createAmbientVolumes();
    volumes.add(ROOM);
    expect(volumes.at(-5, 1, 3, out())).toEqual({ ambient: 1, environment: 1 });
    const deep = volumes.at(5, 1.5, 3, out());
    expect(deep.ambient).toBeCloseTo(0.2, 9);
    expect(deep.environment).toBeCloseTo(0.1, 9);
    const door = volumes.at(0.5, 1.5, 3, out());
    expect(door.ambient).toBeCloseTo(0.6, 9);
    expect(door.environment).toBeCloseTo(0.55, 9);
  });

  it('multiplies overlapping volumes and forgets removed ones', () => {
    const volumes = createAmbientVolumes();
    volumes.add(ROOM);
    const remove = volumes.add({ ...ROOM, ambient: 0.5, environment: 0.5 });
    expect(volumes.count).toBe(2);
    expect(volumes.at(5, 1.5, 3, out()).ambient).toBeCloseTo(0.1, 9);
    remove();
    expect(volumes.count).toBe(1);
    expect(volumes.at(5, 1.5, 3, out()).ambient).toBeCloseTo(0.2, 9);
    remove();
    expect(volumes.count).toBe(1);
  });
});

describe('inside', () => {
  it('is the deepest volume’s weight, 0 outside every volume', () => {
    const volumes = createAmbientVolumes();
    volumes.add({ min: [0, 0, 0], max: [10, 4, 10], ambient: 0.2, environment: 0.1, fadeM: 2 });
    expect(volumes.inside(-1, 1, 5)).toBe(0);
    expect(volumes.inside(1, 2, 5)).toBeCloseTo(0.5);
    expect(volumes.inside(5, 2, 5)).toBe(1);
  });
});
