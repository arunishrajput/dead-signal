import { describe, expect, it } from 'vitest';
import type { LoadStep } from './loading';
import { LOAD_STEPS, loadProgress, pendingStep } from './loading';

describe('loading progress', () => {
  it('runs from 0 to exactly 1 as the steps complete', () => {
    const done = new Set<LoadStep>();
    expect(loadProgress(done)).toBe(0);
    let previous = 0;
    for (const step of LOAD_STEPS) {
      done.add(step);
      const now = loadProgress(done);
      expect(now).toBeGreaterThan(previous);
      previous = now;
    }
    expect(previous).toBeCloseTo(1);
  });

  it('names the first pending step, in order, even if later ones finished first', () => {
    expect(pendingStep(new Set())).toBe('code');
    expect(pendingStep(new Set<LoadStep>(['code', 'world']))).toBe('renderer');
    expect(pendingStep(new Set(LOAD_STEPS))).toBeNull();
  });
});
