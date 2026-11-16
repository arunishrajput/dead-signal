import { MAST_TUNING } from '@content/tuning/mast';
import { describe, expect, it } from 'vitest';
import { mastBlink } from './mast-meshes';

describe('the mast’s lights (P16.3)', () => {
  const t = MAST_TUNING.lights;
  it('blink: on for their share of each period with soft edges, dark the rest', () => {
    expect(mastBlink(t, 0, true)).toBe(0);
    expect(mastBlink(t, t.periodS * t.onShare * 0.5, true)).toBe(1);
    expect(mastBlink(t, t.periodS * 0.8, true)).toBe(0);
    expect(mastBlink(t, t.periodS * 10 + t.periodS * t.onShare * 0.5, true)).toBe(1);
    const edge = mastBlink(t, t.edgeS / 2, true);
    expect(edge).toBeGreaterThan(0);
    expect(edge).toBeLessThan(1);
  });
  it('are faint by day', () => {
    expect(mastBlink(t, t.periodS * t.onShare * 0.5, false)).toBe(t.dayLevel);
  });
});
