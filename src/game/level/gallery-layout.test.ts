import type { AssetRecord } from '@engine/assets';
import { describe, expect, it } from 'vitest';
import { exhibitName, exhibitPosition, galleryIds, nearestExhibit } from './gallery-layout';

const rec = (type: AssetRecord['type']): AssetRecord =>
  type === 'audio'
    ? { type, group: 'dev', bytes: 1, url: 'a', loop: false }
    : type === 'texture'
      ? { type, group: 'dev', bytes: 1, gpuBytes: 1, maps: {} }
      : ({ type, group: 'dev', bytes: 1, gpuBytes: 1, url: 'a', lodTris: [1] } as AssetRecord);

describe('gallery layout', () => {
  it('shows models and texture sets only, in the given order', () => {
    const table: Record<string, AssetRecord> = {
      'hdri/a-01': { type: 'hdri', group: 'dev', bytes: 1, gpuBytes: 1, url: 'h' },
      'mdl/b-01': rec('model'),
      'sfx/c-01': rec('audio'),
      'tex/d-01': rec('texture'),
    };
    expect(galleryIds(Object.keys(table), (id) => table[id] as AssetRecord)).toEqual([
      'mdl/b-01',
      'tex/d-01',
    ]);
  });

  it('centres the row on the origin and finds the nearest exhibit', () => {
    expect(exhibitPosition(0, 3, [1, 0, -2], 2)).toEqual([-1, 0, -2]);
    expect(exhibitPosition(2, 3, [1, 0, -2], 2)).toEqual([3, 0, -2]);
    expect(nearestExhibit(0.2, 3, [1, 0, -2], 2)).toBe(1);
    expect(nearestExhibit(-50, 3, [1, 0, -2], 2)).toBe(0);
    expect(nearestExhibit(50, 3, [1, 0, -2], 2)).toBe(2);
    expect(nearestExhibit(0, 0, [0, 0, 0], 2)).toBe(-1);
    expect(exhibitName('mdl/b-01')).toBe('exhibit:mdl/b-01');
  });
});
