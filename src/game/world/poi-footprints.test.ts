import { TEST_PREFAB } from '@content/pois/test-prefab';
import { PoiPrefabSchema } from '@content/schemas/prefab.schema';
import { expandPrefab } from '@game/buildings/prefab-expand';
import { describe, expect, it } from 'vitest';
import { createGroundMask } from './poi-footprints';

const house = PoiPrefabSchema.parse({
  id: 'prefab:t',
  poi: 'poi:t',
  buildings: [
    {
      id: 'house',
      position: [2, 0, 1],
      footprint: [4, 3],
      storeys: [{}],
      roof: { style: 'tin' },
      paint: { color: '#ffffff', peel: 0 },
    },
  ],
});

describe('createGroundMask', () => {
  it('turns a footprint with the POI yaw (local x → −z at 90°)', () => {
    const mask = createGroundMask(
      [{ id: 'poi:t', position: [100, 50], yawDeg: 90 }],
      { 'poi:t': house },
      0,
    );
    // The footprint's centre (4, 2.5) in POI space lands at (102.5, 46).
    expect(mask.inside(102.5, 46)).toBe(true);
    // Depth (3 m) runs along world x, width (4 m) along world z.
    expect(mask.inside(103.9, 46)).toBe(true);
    expect(mask.inside(104.1, 46)).toBe(false);
    expect(mask.inside(102.5, 44.1)).toBe(true);
    expect(mask.inside(102.5, 43.9)).toBe(false);
    expect(mask.inside(0, 0)).toBe(false);
  });

  it('grows by the margin', () => {
    const mask = createGroundMask(
      [{ id: 'poi:t', position: [0, 0], yawDeg: 0 }],
      { 'poi:t': house },
      0.5,
    );
    expect(mask.inside(6.4, 2)).toBe(true);
    expect(mask.inside(6.6, 2)).toBe(false);
  });

  it('covers every room the builder makes, at any POI yaw', () => {
    for (const yawDeg of [0, 90, 180, -90]) {
      const poi = { id: TEST_PREFAB.poi, position: [-40, 75] as const, yawDeg };
      const mask = createGroundMask([poi], { [TEST_PREFAB.poi]: TEST_PREFAB }, 0);
      const { rooms } = expandPrefab(TEST_PREFAB, { x: -40, y: 0, z: 75, yawDeg });
      expect(rooms.length).toBeGreaterThan(0);
      for (const room of rooms) {
        const x = (room.min[0] + room.max[0]) / 2;
        const z = (room.min[2] + room.max[2]) / 2;
        expect(mask.inside(x, z), `${room.id} at yaw ${yawDeg}`).toBe(true);
      }
    }
  });

  it('skips POIs without a prefab', () => {
    const mask = createGroundMask([{ id: 'poi:none', position: [0, 0], yawDeg: 0 }], {}, 0);
    expect(mask.pois).toHaveLength(0);
    expect(mask.inside(0, 0)).toBe(false);
  });
});
