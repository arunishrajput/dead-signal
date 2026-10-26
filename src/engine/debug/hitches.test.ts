import { createScheduler } from '@engine/core/scheduler';
import { describe, expect, it } from 'vitest';
import { createHitchLog, formatHitch } from './hitches';

const INFO = { programs: 10, drawCalls: 120, postDrawCalls: 14 };

describe('hitch log', () => {
  it('keeps only frames over the threshold, with the systems that ran slow that frame', () => {
    const scheduler = createScheduler();
    scheduler.profile = true;
    let busyMs = 0;
    scheduler.register({
      id: 'test.busy',
      phase: 'update',
      enabled: true,
      update: () => {
        const until = performance.now() + busyMs;
        while (performance.now() < until) {
          // spin
        }
      },
    });
    const log = createHitchLog(scheduler, 50);
    scheduler.frame(1 / 60);
    expect(log.record(16, INFO, () => [])).toBeNull();
    busyMs = 2;
    scheduler.frame(1 / 60);
    const hitch = log.record(70, { ...INFO, programs: 13 }, () => ['chunks 3 building']);
    expect(hitch).not.toBeNull();
    expect(hitch?.frameMs).toBe(70);
    expect(hitch?.newPrograms).toBe(3);
    expect(hitch?.top[0]?.[0]).toBe('test.busy');
    expect(hitch?.context).toEqual(['chunks 3 building']);
    expect(formatHitch(hitch as NonNullable<typeof hitch>)).toMatch(
      /^hitch 70 ms .*test\.busy.*programs \+3 calls 120\+14 \| chunks 3 building$/,
    );
    expect(log.list()).toHaveLength(1);
  });

  it('forgets the oldest past its capacity', () => {
    const log = createHitchLog(createScheduler(), 50, 2);
    for (const ms of [60, 70, 80]) log.record(ms, INFO, () => []);
    expect(log.list().map((h) => h.frameMs)).toEqual([70, 80]);
  });
});
