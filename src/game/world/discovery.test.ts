import { MAP_TUNING } from '@content/tuning/map';
import { describe, expect, it } from 'vitest';
import { discover } from './discovery';

const PLACES = [
  { id: 'poi:a', position: [0, 0] as const, padRadiusM: 30 },
  { id: 'poi:b', position: [100, 0] as const },
];

describe('discovery (GDD §11)', () => {
  it("finds a place within its pad's edge plus the margin, at least the base reach", () => {
    expect(discover(PLACES, 44, 0, [], MAP_TUNING).found).toEqual(['poi:a']);
    expect(discover(PLACES, 46, 0, [], MAP_TUNING).found).toEqual([]);
    expect(discover(PLACES, 100 - 34, 0, [], MAP_TUNING).found).toEqual(['poi:b']);
  });

  it('only reports new places', () => {
    expect(discover(PLACES, 0, 0, ['poi:a'], MAP_TUNING).found).toEqual([]);
  });

  it('places the player near a landmark, the nearest one, none in between', () => {
    expect(discover(PLACES, 5, 0, ['poi:a'], MAP_TUNING).here).toBe('poi:a');
    expect(discover(PLACES, 50, 0, ['poi:a', 'poi:b'], MAP_TUNING).here).toBeNull();
    expect(discover(PLACES, 90, 0, ['poi:a', 'poi:b'], MAP_TUNING).here).toBe('poi:b');
  });
});
