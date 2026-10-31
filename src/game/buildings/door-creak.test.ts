import { DHABA_PREFAB } from '@content/pois/dhaba';
import { describe, expect, it } from 'vitest';
import { expandPrefab } from './prefab-expand';

describe('a door’s creak chance', () => {
  const { doors } = expandPrefab(DHABA_PREFAB, { x: -860, y: 44, z: -720, yawDeg: 180 });

  it('carries a prefab’s own chance to the expanded door (the dhaba’s back room always creaks)', () => {
    expect(doors.find((d) => d.id === 'poi:dhaba/door:back-room')?.creak).toBe(1);
  });

  it('leaves it unset otherwise, for the doors’ tuning to decide', () => {
    const pco = doors.find((d) => d.id === 'poi:dhaba/door:pco');
    expect(pco).toBeDefined();
    expect(pco?.creak).toBeUndefined();
  });
});
