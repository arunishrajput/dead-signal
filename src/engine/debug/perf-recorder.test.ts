import { describe, expect, it } from 'vitest';
import { createPerfRecorder, distribution } from './perf-recorder';

const PHASES = ['update', 'streaming', 'render'];
const recorder = () => createPerfRecorder({ phases: PHASES, renderPhase: 'render', hitchMs: 50 });

describe('distribution', () => {
  it('reports the mean, nearest-rank percentiles and max', () => {
    const values = Array.from({ length: 100 }, (_, i) => i + 1);
    expect(distribution(values)).toEqual({ mean: 50.5, p50: 50, p95: 95, p99: 99, max: 100 });
  });

  it('is all zeros when empty', () => {
    expect(distribution([])).toEqual({ mean: 0, p50: 0, p95: 0, p99: 0, max: 0 });
  });
});

describe('createPerfRecorder', () => {
  it('records nothing until started', () => {
    const r = recorder();
    r.record(16, [1, 1, 1], 10, 100);
    expect(r.recording).toBe(false);
    r.start(10);
    expect(r.stop().frames).toBe(0);
  });

  it('summarizes frames, phases, systems, counts and hitches', () => {
    const r = recorder();
    r.start(100);
    for (let i = 0; i < 9; i++) r.record(16, [2, 0.5, 3], 120, 50_000);
    r.record(80, [2, 6, 3], 140, 60_000);
    const run = r.stop(['streaming']);
    expect(run.frames).toBe(10);
    expect(run.durationS).toBeCloseTo(0.224, 6);
    expect(run.hitches).toBe(1);
    expect(run.frameMs.max).toBe(80);
    expect(run.frameMs.p50).toBe(16);
    expect(run.phases.streaming?.max).toBe(6);
    // Systems: update + streaming, without render.
    expect(run.systemsMs.p50).toBeCloseTo(2.5, 6);
    expect(run.systemsMs.max).toBeCloseTo(8, 6);
    expect(run.drawCalls.max).toBe(140);
    expect(run.triangles.p50).toBe(50_000);
    expect(run.series.frameMs).toHaveLength(10);
    expect(run.series.streaming?.[9]).toBe(6);
    expect(run.series.update).toBeUndefined();
    expect(r.recording).toBe(false);
  });

  it('cancels timestamp jitter in the paired frame times, but not a missed vsync', () => {
    const r = recorder();
    r.start(100);
    for (let i = 0; i < 20; i++) r.record(i % 2 ? 12 : 8, [0, 0, 0], 0, 0);
    const jitter = r.stop();
    expect(jitter.frameMs.max).toBe(12);
    expect(jitter.framePairMs.max).toBe(10);
    r.start(100);
    for (let i = 0; i < 20; i++) r.record(i === 10 ? 33.4 : 16.7, [0, 0, 0], 0, 0);
    expect(r.stop().framePairMs.max).toBeCloseTo(25.05, 4);
  });

  it('drops frames past its capacity and says so', () => {
    const r = recorder();
    r.start(3);
    for (let i = 0; i < 5; i++) r.record(16, [0, 0, 0], 0, 0);
    const run = r.stop();
    expect(run.frames).toBe(3);
    expect(run.truncated).toBe(true);
  });

  it('starts fresh each time', () => {
    const r = recorder();
    r.start(10);
    r.record(100, [0, 0, 0], 0, 0);
    r.stop();
    r.start(10);
    r.record(16, [0, 0, 0], 0, 0);
    const run = r.stop();
    expect(run.frames).toBe(1);
    expect(run.truncated).toBe(false);
    expect(run.frameMs.max).toBe(16);
  });
});
