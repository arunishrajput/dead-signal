import { describe, expect, it } from 'vitest';
import { createDriftTracker, maxDrift, resetDrift, trackDrift } from './drift';

describe('planted drift', () => {
  it('measures how far a planted joint moved from its plant point', () => {
    const d = createDriftTracker(2);
    trackDrift(d, 0, true, 1, 0, 1, 0);
    trackDrift(d, 0, true, 1.01, 0, 1, 0.1);
    trackDrift(d, 0, true, 1.005, 0, 1, 0.2);
    expect(maxDrift(d, 0.2, 4)).toBeCloseTo(0.01, 12);
  });

  it('ignores swings and starts each plant afresh', () => {
    const d = createDriftTracker(1);
    trackDrift(d, 0, true, 0, 0, 0, 0);
    trackDrift(d, 0, false, 5, 0, 0, 0.1);
    trackDrift(d, 0, true, 3, 0, 0, 0.2);
    trackDrift(d, 0, true, 3, 0, 0.002, 0.3);
    expect(maxDrift(d, 0.3, 4)).toBeCloseTo(0.002, 12);
  });

  it('forgets plants older than the window, and everything on reset', () => {
    const d = createDriftTracker(1);
    trackDrift(d, 0, true, 0, 0, 0, 0);
    trackDrift(d, 0, true, 0.5, 0, 0, 1);
    trackDrift(d, 0, false, 0, 0, 0, 1.1);
    trackDrift(d, 0, true, 0, 0, 0, 2);
    trackDrift(d, 0, true, 0.01, 0, 0, 6);
    expect(maxDrift(d, 6, 4)).toBeCloseTo(0.01, 12);
    expect(maxDrift(d, 6, 10)).toBeCloseTo(0.5, 12);
    resetDrift(d);
    expect(maxDrift(d, 6, 10)).toBe(0);
  });
});
