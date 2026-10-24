import { describe, expect, it } from 'vitest';
import { createFrameLimiter } from './frame-limiter';

const run = (fps: number | null, displayHz: number, seconds: number) => {
  const limiter = createFrameLimiter();
  limiter.fps = fps;
  const dt = 1 / displayHz;
  const ran: number[] = [];
  for (let i = 0; i < displayHz * seconds; i++) {
    const out = limiter.tick(dt);
    if (out !== null) ran.push(out);
  }
  return ran;
};

describe('frame limiter', () => {
  it('passes every frame through when off', () => {
    const ran = run(null, 60, 1);
    expect(ran).toHaveLength(60);
    expect(ran[0]).toBeCloseTo(1 / 60);
  });

  it('runs every other frame at 30 FPS on a 60 Hz display, with the merged delta', () => {
    const ran = run(30, 60, 2);
    expect(ran).toHaveLength(60);
    for (const dt of ran) expect(dt).toBeCloseTo(1 / 30);
  });

  it('matches a target that does not divide the display rate on average', () => {
    const ran = run(24, 60, 5);
    expect(ran.length).toBeGreaterThanOrEqual(119);
    expect(ran.length).toBeLessThanOrEqual(121);
    // No simulated time is lost: the deltas add up to the elapsed time (minus the last skip).
    const total = ran.reduce((a, b) => a + b, 0);
    expect(total).toBeGreaterThan(5 - 1 / 24);
    expect(total).toBeLessThanOrEqual(5 + 1e-9);
  });

  it('does not run back-to-back frames to catch up after a stall', () => {
    const limiter = createFrameLimiter();
    limiter.fps = 30;
    expect(limiter.tick(0.5)).toBeCloseTo(0.5);
    expect(limiter.tick(1 / 60)).toBeNull();
  });
});
