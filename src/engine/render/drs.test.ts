import { describe, expect, it } from 'vitest';
import type { DrsController, DrsSettings } from './drs';
import { createDrsController } from './drs';

const S: DrsSettings = {
  minScale: 0.6,
  maxScale: 1,
  step: 0.1,
  budgetMs: 18,
  windowS: 1,
  missShare: 0.1,
  cooldownS: 2,
  probeAfterS: 5,
  maxProbeAfterS: 40,
};

/** Runs `seconds` of frames, each `frameMs(scale)` long, and returns the scales seen. */
function run(drs: DrsController, seconds: number, frameMs: (scale: number) => number): number[] {
  const seen: number[] = [];
  let t = 0;
  while (t < seconds * 1000) {
    const ms = frameMs(drs.state.scale);
    seen.push(drs.update(ms));
    t += ms;
  }
  return seen;
}

describe('dynamic resolution', () => {
  it('stays at full scale while every frame makes the budget', () => {
    const drs = createDrsController(S);
    run(drs, 60, () => 16.7);
    expect(drs.state.scale).toBe(1);
  });

  it('steps down under sustained misses, one step a window plus cooldown, never below min', () => {
    const drs = createDrsController(S);
    const seen = run(drs, 4, () => 33.3);
    expect(drs.state.scale).toBeCloseTo(0.9, 6);
    expect(new Set(seen).size).toBeLessThanOrEqual(3);
    run(drs, 60, () => 33.3);
    expect(drs.state.scale).toBeCloseTo(0.6, 6);
  });

  it('ignores the odd hitch below the miss share', () => {
    const drs = createDrsController(S);
    let n = 0;
    run(drs, 30, () => (++n % 30 === 0 ? 50 : 16.7));
    expect(drs.state.scale).toBe(1);
  });

  it('settles on the largest scale that holds, without flipping back and forth', () => {
    const drs = createDrsController(S);
    // A GPU that makes the budget at 0.8 or below.
    const gpu = (scale: number): number => (scale > 0.8 + 1e-6 ? 22 : 16.7);
    run(drs, 20, gpu);
    expect(drs.state.scale).toBeCloseTo(0.8, 6);
    // Probes up fail, so each comes later than the last: few changes over two minutes.
    const seen = run(drs, 120, gpu);
    let changes = 0;
    for (let i = 1; i < seen.length; i++) if (seen[i] !== seen[i - 1]) changes++;
    expect(changes).toBeLessThanOrEqual(8);
    expect(drs.state.probeAfterS).toBe(S.maxProbeAfterS);
    expect(drs.state.scale).toBeGreaterThanOrEqual(0.8 - 1e-6);
  });

  it('climbs back to full scale once the load goes', () => {
    const drs = createDrsController(S);
    run(drs, 20, () => 33.3);
    expect(drs.state.scale).toBeLessThan(1);
    run(drs, 60, () => 16.7);
    expect(drs.state.scale).toBe(1);
  });

  it('judges by time, not frames: the same at 60 and 144 Hz', () => {
    const a = createDrsController(S);
    const b = createDrsController(S);
    run(a, 10, () => 33.3);
    run(b, 10, () => 30);
    expect(a.state.scale).toBeCloseTo(b.state.scale, 6);
    a.reset();
    expect(a.state).toMatchObject({ scale: 1, probing: false, probeAfterS: S.probeAfterS });
  });
});
