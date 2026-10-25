import { describe, expect, it, vi } from 'vitest';
import type { Phase, System, SystemContext } from './scheduler';
import { createScheduler } from './scheduler';

const STEP = 1 / 60;

function system(
  id: string,
  phase: Phase,
  update: (ctx: SystemContext, dt: number) => void = () => {},
  extra: Partial<System> = {},
): System {
  return { id, phase, enabled: true, update, ...extra };
}

describe('scheduler ordering', () => {
  it('runs phases in pipeline order regardless of registration order', () => {
    const s = createScheduler();
    const log: string[] = [];
    for (const phase of ['render', 'update', 'input', 'lateUpdate', 'time', 'preUpdate'] as const) {
      s.register(system(phase, phase, () => log.push(phase)));
    }
    s.register(system('fixed', 'fixed', () => log.push('fixed')));
    s.register(system('streaming', 'streaming', () => log.push('streaming')));
    s.frame(STEP);
    expect(log).toEqual([
      'input',
      'time',
      'preUpdate',
      'fixed',
      'update',
      'streaming',
      'lateUpdate',
      'render',
    ]);
  });

  it('sorts by order within a phase and keeps registration order for ties', () => {
    const s = createScheduler();
    const log: string[] = [];
    s.register(system('b', 'update', () => log.push('b'), { order: 5 }));
    s.register(system('a', 'update', () => log.push('a'), { order: -1 }));
    s.register(system('c', 'update', () => log.push('c'), { order: 5 }));
    s.register(system('d', 'update', () => log.push('d')));
    s.frame(STEP);
    expect(log).toEqual(['a', 'd', 'b', 'c']);
  });

  it('rejects duplicate ids and invalid tick rates', () => {
    const s = createScheduler();
    s.register(system('x', 'update'));
    expect(() => s.register(system('x', 'update'))).toThrow(/duplicate/);
    expect(() => s.register(system('y', 'fixed', undefined, { tickHz: 10 }))).toThrow(/tickHz/);
    expect(() => s.register(system('z', 'update', undefined, { tickHz: 0 }))).toThrow(/tickHz/);
  });
});

describe('scheduler fixed step', () => {
  it('accumulates frame time into fixed steps and exposes alpha', () => {
    const s = createScheduler();
    const dts: number[] = [];
    s.register(system('physics', 'fixed', (_, dt) => dts.push(dt)));
    s.frame(STEP * 0.5);
    expect(dts).toHaveLength(0);
    expect(s.ctx.alpha).toBeCloseTo(0.5);
    s.frame(STEP * 2);
    expect(dts).toEqual([STEP, STEP]);
    expect(s.ctx.substeps).toBe(2);
    expect(s.ctx.alpha).toBeCloseTo(0.5);
  });

  it('caps substeps per frame and drops the excess', () => {
    const s = createScheduler({ maxSubsteps: 4, maxFrameDtS: 1 });
    let steps = 0;
    s.register(system('physics', 'fixed', () => steps++));
    s.frame(STEP * 10.25);
    expect(steps).toBe(4);
    expect(s.ctx.alpha).toBeCloseTo(0.25);
    expect(s.droppedS).toBeCloseTo(STEP * 6);
  });

  it('clamps a long frame to maxFrameDtS', () => {
    const s = createScheduler({ maxFrameDtS: 0.1, maxSubsteps: 100 });
    let steps = 0;
    const frameDts: number[] = [];
    s.register(system('physics', 'fixed', () => steps++));
    s.register(system('camera', 'update', (_, dt) => frameDts.push(dt)));
    s.frame(5);
    expect(frameDts).toEqual([0.1]);
    expect(steps).toBe(6); // floor(0.1 / (1/60))
  });
});

describe('scheduler throttling', () => {
  it('ticks a throttled system at its rate with the time since its last tick', () => {
    const s = createScheduler();
    const dts: number[] = [];
    s.register(system('ai', 'preUpdate', (_, dt) => dts.push(dt), { tickHz: 10 }));
    for (let i = 0; i < 60; i++) s.frame(STEP);
    expect(dts).toHaveLength(10);
    // The first system of a rate ticks on frame 1; every later tick covers 6 frames.
    expect(dts[0]).toBeCloseTo(STEP);
    for (const dt of dts.slice(1)) expect(dt).toBeCloseTo(0.1);
  });

  it('staggers systems that share a rate onto different frames', () => {
    const s = createScheduler();
    const frames: Record<string, number[]> = { a: [], b: [], c: [] };
    for (const id of ['a', 'b', 'c'] as const) {
      s.register(system(id, 'preUpdate', (ctx) => frames[id]?.push(ctx.frame), { tickHz: 10 }));
    }
    for (let i = 0; i < 12; i++) s.frame(STEP);
    const firstTicks = Object.values(frames).map((f) => f[0]);
    expect(new Set(firstTicks).size).toBe(3);
    for (const f of Object.values(frames)) expect(f).toHaveLength(2);
  });

  it('ticks at most once per frame after a hitch', () => {
    const s = createScheduler({ maxFrameDtS: 1 });
    let ticks = 0;
    s.register(system('ai', 'preUpdate', () => ticks++, { tickHz: 10 }));
    s.frame(STEP);
    s.frame(0.5);
    s.frame(STEP);
    expect(ticks).toBe(2);
  });
});

describe('scheduler lifecycle', () => {
  it('skips disabled systems and resumes them when re-enabled', () => {
    const s = createScheduler();
    let n = 0;
    const sys = system('x', 'update', () => n++);
    s.register(sys);
    sys.enabled = false;
    s.frame(STEP);
    sys.enabled = true;
    s.frame(STEP);
    expect(n).toBe(1);
  });

  it('waits for an async init before updating', async () => {
    const s = createScheduler();
    let n = 0;
    let finishInit = (): void => {};
    s.register(
      system('x', 'update', () => n++, {
        init: () =>
          new Promise<void>((resolve) => {
            finishInit = resolve;
          }),
      }),
    );
    s.frame(STEP);
    expect(n).toBe(0);
    finishInit();
    await Promise.resolve();
    s.frame(STEP);
    expect(n).toBe(1);
  });

  it('unregister disposes the system and stops updates', () => {
    const s = createScheduler();
    const dispose = vi.fn();
    let n = 0;
    const unregister = s.register(system('x', 'update', () => n++, { dispose }));
    s.frame(STEP);
    unregister();
    unregister();
    s.frame(STEP);
    expect(n).toBe(1);
    expect(dispose).toHaveBeenCalledOnce();
    expect(s.systems()).toEqual([]);
  });

  it('handles registering and unregistering systems mid-frame', () => {
    const s = createScheduler();
    const log: string[] = [];
    let removeB = (): void => {};
    s.register(
      system('a', 'update', () => {
        log.push('a');
        removeB();
        if (!s.systems().some((x) => x.id === 'c')) {
          s.register(system('c', 'update', () => log.push('c')));
        }
      }),
    );
    removeB = s.register(system('b', 'update', () => log.push('b')));
    s.frame(STEP);
    s.frame(STEP);
    expect(log).toEqual(['a', 'a', 'c']);
  });

  it('disables a throwing system, reports it and keeps the frame going', () => {
    const onSystemError = vi.fn();
    const s = createScheduler({ onSystemError });
    let after = 0;
    s.register(
      system('bad', 'update', () => {
        throw new Error('boom');
      }),
    );
    s.register(system('good', 'update', () => after++));
    s.frame(STEP);
    s.frame(STEP);
    expect(onSystemError).toHaveBeenCalledOnce();
    expect(onSystemError).toHaveBeenCalledWith('bad', expect.any(Error));
    expect(after).toBe(2);
    expect(s.systems().find((x) => x.id === 'bad')?.enabled).toBe(false);
  });

  it('clear() disposes everything and leaves the scheduler usable', () => {
    const s = createScheduler();
    const dispose = vi.fn();
    s.register(system('x', 'update', undefined, { dispose }));
    s.register(system('y', 'render', undefined, { dispose }));
    s.clear();
    expect(dispose).toHaveBeenCalledTimes(2);
    s.register(system('x', 'update'));
    expect(s.systems()).toHaveLength(1);
  });
});

describe('scheduler pause and profiling', () => {
  it('runs only input, streaming, lateUpdate and render while paused, and freezes sim time', () => {
    const s = createScheduler();
    const log: string[] = [];
    for (const phase of [
      'input',
      'time',
      'preUpdate',
      'fixed',
      'update',
      'streaming',
      'lateUpdate',
      'render',
    ] as const) {
      s.register(system(phase, phase, () => log.push(phase)));
    }
    s.paused = true;
    s.frame(STEP);
    expect(log).toEqual(['input', 'streaming', 'lateUpdate', 'render']);
    expect(s.ctx.elapsedS).toBe(0);
    expect(s.ctx.paused).toBe(true);
  });

  it('measures phase and system time only while profiling', () => {
    let t = 0;
    const s = createScheduler({ now: () => t });
    s.register(
      system('slow', 'update', () => {
        t += 2;
      }),
    );
    s.frame(STEP);
    expect([...s.phaseMs].every((ms) => ms === 0)).toBe(true);
    s.profile = true;
    for (let i = 0; i < 200; i++) s.frame(STEP);
    expect(s.phaseMs[4]).toBeCloseTo(2); // 'update'
    expect(s.systems()[0]?.ms).toBeCloseTo(2);
  });

  it("keeps the latest frame's phase time unsmoothed, zero for phases a pause skips", () => {
    let t = 0;
    let cost = 3;
    const s = createScheduler({ now: () => t });
    s.register(
      system('varying', 'update', () => {
        t += cost;
      }),
    );
    s.profile = true;
    s.frame(STEP);
    cost = 7;
    s.frame(STEP);
    expect(s.phaseLastMs[4]).toBe(7);
    s.paused = true;
    s.frame(STEP);
    expect(s.phaseLastMs[4]).toBe(0);
    s.profile = false;
    expect([...s.phaseLastMs].every((ms) => ms === 0)).toBe(true);
  });
});
