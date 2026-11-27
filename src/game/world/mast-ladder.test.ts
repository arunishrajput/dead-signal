import { MAST_TUNING } from '@content/tuning/mast';
import { describe, expect, it } from 'vitest';
import { ladderPoint, mastHalfAt, rungHeights } from './mast-ladder';

describe('the mast’s ladder (P17.4)', () => {
  const foot = { x: 100, y: 120, z: 774 };
  const t = MAST_TUNING;

  it('runs up the south face’s outside, following the taper', () => {
    const p = { x: 0, y: 0, z: 0 };
    ladderPoint(t, foot, 0, p);
    expect(p).toEqual({ x: 100, y: 120, z: 774 - t.baseM / 2 - t.ladder.outM });
    ladderPoint(t, foot, t.ladder.topM, p);
    expect(p.y).toBe(120 + t.ladder.topM);
    expect(p.z).toBeCloseTo(774 - mastHalfAt(t, t.ladder.topM) - t.ladder.outM);
    // Nearer the mast's axis higher up (the lattice narrows).
    expect(p.z).toBeGreaterThan(774 - t.baseM / 2 - t.ladder.outM);
  });

  it('stops at its ends', () => {
    const p = { x: 0, y: 0, z: 0 };
    expect(ladderPoint(t, foot, -3, p).y).toBe(120);
    expect(ladderPoint(t, foot, t.ladder.topM + 5, p).y).toBe(120 + t.ladder.topM);
  });

  it('has a rung every rung spacing to the top', () => {
    const rungs = rungHeights(t);
    expect(rungs[0]).toBeCloseTo(t.ladder.rungM);
    expect(rungs.length).toBe(Math.floor(t.ladder.topM / t.ladder.rungM + 1e-6));
  });
});
