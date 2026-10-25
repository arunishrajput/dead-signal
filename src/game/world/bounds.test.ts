import type { BoundsTuning } from '@content/tuning/bounds';
import { describe, expect, it } from 'vitest';
import { boundsFogDensity, createBoundsMonitor } from './bounds';

const TUNING: BoundsTuning = {
  fogDensity: 0.004,
  edgeFogDensity: 0.03,
  edgeRampM: 100,
  wall: { bottomM: -200, heightM: 1000, thicknessM: 4 },
  recovery: { belowGroundM: 8, outsideM: 6, safeHeightM: 1.5, safeInsetM: 2, safeIntervalS: 0.5 },
};

/** Ground at y = 10 everywhere. */
const monitor = () =>
  createBoundsMonitor({
    playableM: 950,
    tuning: TUNING,
    groundHeight: () => 10,
    fallback: [0, 10, 0],
  });

describe('createBoundsMonitor', () => {
  it('rises from 0 well inside to 1 at the playable edge', () => {
    const m = monitor();
    m.update(0, 10, 0, 0.1);
    expect(m.state.edge).toBe(0);
    m.update(900, 10, 0, 0.1); // 50 m inside: half way up the ramp
    expect(m.state.edge).toBeCloseTo(0.5, 6);
    m.update(-200, 10, 949.9, 0.1);
    expect(m.state.edge).toBeGreaterThan(0.99);
    expect(m.state.insideM).toBeCloseTo(0.1, 6);
  });

  it('records safe spots on the ground, inside the edge, every interval', () => {
    const m = monitor();
    m.update(100, 10.2, 50, 0.6);
    expect(m.state.hasSafe).toBe(true);
    expect(m.state.lastSafe).toEqual({ x: 100, y: 10.2, z: 50 });
    // Too soon, then in the air: neither counts.
    m.update(120, 10, 50, 0.1);
    m.update(140, 14, 50, 0.6);
    expect(m.state.lastSafe.x).toBe(100);
    m.update(160, 10, 50, 0.6);
    expect(m.state.lastSafe.x).toBe(160);
  });

  it('sends the player back to the last safe spot when outside or under the ground', () => {
    const m = monitor();
    m.update(500, 10, 500, 1);
    expect(m.update(955, 10, 0, 0.1)).toBeNull(); // past the edge, within the margin
    expect(m.update(957, 10, 0, 0.1)).toEqual({
      reason: 'outside',
      recoverTo: { x: 500, y: 10, z: 500 },
    });
    expect(m.update(300, 1.9, 300, 0.1)).toEqual({
      reason: 'below-ground',
      recoverTo: { x: 500, y: 10, z: 500 },
    });
    expect(m.state.recoveries).toBe(2);
  });

  it('falls back to the spawn before any safe spot', () => {
    expect(monitor().update(0, -50, 0, 0.1)?.recoverTo).toEqual({ x: 0, y: 10, z: 0 });
  });
});

describe('boundsFogDensity', () => {
  it('goes from the base density to the edge density', () => {
    expect(boundsFogDensity(0, TUNING)).toBe(0.004);
    expect(boundsFogDensity(1, TUNING)).toBeCloseTo(0.03, 9);
    expect(boundsFogDensity(0.5, TUNING)).toBeCloseTo(0.004 + 0.026 * 0.25, 9);
  });
});
