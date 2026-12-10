import { describe, expect, it } from 'vitest';
import { cascadesDraw } from './key-light';

describe('cascadesDraw', () => {
  const MIN = 0.04;
  const WARM = 2;

  it('draws when the light is bright enough for a shadow', () => {
    expect(cascadesDraw(0.5, MIN, WARM, WARM)).toBe(true);
    expect(cascadesDraw(MIN, MIN, WARM, WARM)).toBe(true);
  });

  it('empties a dim night’s cascades once they have drawn in full since the scene was drawn', () => {
    expect(cascadesDraw(0.01, MIN, WARM, WARM)).toBe(false);
  });

  it('keeps a dim night’s cascades full until then, so their pipelines compile at load', () => {
    expect(cascadesDraw(0.01, MIN, 0, WARM)).toBe(true);
    expect(cascadesDraw(0.01, MIN, WARM - 1, WARM)).toBe(true);
  });

  it('with no warm-up asked for, only the light decides', () => {
    expect(cascadesDraw(0.01, MIN, 0, 0)).toBe(false);
    expect(cascadesDraw(0.5, MIN, 0, 0)).toBe(true);
  });
});
