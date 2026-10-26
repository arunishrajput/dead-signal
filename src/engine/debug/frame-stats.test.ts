import { describe, expect, it } from 'vitest';
import { createFrameStats } from './frame-stats';

describe('createFrameStats', () => {
  it('reports zeros before any frame', () => {
    expect(createFrameStats().snapshot()).toMatchObject({
      fps: 0,
      frameMs: 0,
      p95Ms: 0,
      samples: 0,
    });
  });

  it('computes mean, fps, p95 and max over the window', () => {
    const stats = createFrameStats(100);
    for (let i = 0; i < 95; i++) stats.record(10);
    for (let i = 0; i < 5; i++) stats.record(40);
    const s = stats.snapshot();
    expect(s.frameMs).toBeCloseTo(11.5);
    expect(s.fps).toBeCloseTo(1000 / 11.5);
    expect(s.p95Ms).toBe(10);
    expect(s.maxMs).toBe(40);
    expect(s.samples).toBe(100);
  });

  it('forgets frames older than the window', () => {
    const stats = createFrameStats(4);
    for (const ms of [100, 100, 100, 100, 16, 16, 16, 16]) stats.record(ms);
    expect(stats.snapshot().maxMs).toBe(16);
  });

  it('keeps the latest render info and resets the timings', () => {
    const stats = createFrameStats();
    stats.setRenderInfo(12, 3400, 5);
    stats.record(16);
    stats.reset();
    expect(stats.snapshot()).toMatchObject({
      samples: 0,
      drawCalls: 12,
      triangles: 3400,
      postDrawCalls: 5,
    });
  });
});
