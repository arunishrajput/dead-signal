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

  it('holds them full through a flash’s flicker, then lets a dim night empty them', () => {
    const HOLD = 1.5;
    // Between two strokes: dim for 0.1 s.
    expect(cascadesDraw(0.01, MIN, WARM, WARM, 0.1, HOLD)).toBe(true);
    // Just before the hold ends, and after it.
    expect(cascadesDraw(0.01, MIN, WARM, WARM, 1.49, HOLD)).toBe(true);
    expect(cascadesDraw(0.01, MIN, WARM, WARM, 1.5, HOLD)).toBe(false);
    // A night that was never bright: no hold.
    expect(cascadesDraw(0.01, MIN, WARM, WARM, Number.POSITIVE_INFINITY, HOLD)).toBe(false);
  });

  it('with no warm-up asked for, only the light decides', () => {
    expect(cascadesDraw(0.01, MIN, 0, 0)).toBe(false);
    expect(cascadesDraw(0.5, MIN, 0, 0)).toBe(true);
  });
});
