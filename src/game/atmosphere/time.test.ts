import { TIME_TUNING } from '@content/tuning/time';
import { MINUTES_PER_DAY, parseHhmm } from '@engine/core/clock';
import type { GameEvents } from '@game/events';
import { createGameEvents } from '@game/events';
import { describe, expect, it } from 'vitest';
import { BROADCAST_HOLD, createGameTime, isNightAt, nightOf } from './time';

const at = (day: number, hhmm: string): number => day * MINUTES_PER_DAY + parseHhmm(hhmm);

type Logged = { [K in keyof GameEvents]: [K, GameEvents[K]] }[keyof GameEvents];

function setup(startHhmm?: string) {
  const events = createGameEvents();
  const log: Logged[] = [];
  for (const type of [
    'time:hour',
    'time:dusk',
    'time:dawn',
    'time:midnight',
    'time:held',
    'time:set',
  ] as const) {
    events.on(type, (e) => log.push([type, e] as Logged));
  }
  const time = createGameTime({ events, startHhmm });
  // Real seconds to run `gameMinutes` at the tuning's scale, in 60 Hz frames.
  const run = (gameMinutes: number): void => {
    const frames = Math.round((gameMinutes * 60 * 60) / TIME_TUNING.timeScale);
    for (let i = 0; i < frames; i++) time.tick(1 / 60);
  };
  return { time, log, run };
}

describe('game time', () => {
  it("starts at the tuning start (the Prologue's night), or at ?time= on Night 1's day", () => {
    const { start, debugStartDay } = TIME_TUNING;
    expect(setup().time.clock.minutes).toBe(start.day * MINUTES_PER_DAY + start.minuteOfDay);
    expect(nightOf(setup().time.clock.minutes)).toBe(0);
    expect(setup('03:15').time.clock.minutes).toBe(at(debugStartDay, '03:15'));
    expect(nightOf(setup('22:00').time.clock.minutes)).toBe(1);
  });

  it('counts nights from dusk to dusk', () => {
    expect(nightOf(at(0, '18:29'))).toBe(-1);
    expect(nightOf(at(0, '18:30'))).toBe(0);
    expect(nightOf(at(1, '03:00'))).toBe(0);
    expect(nightOf(at(1, '12:00'))).toBe(0);
    expect(nightOf(at(1, '18:30'))).toBe(1);
    expect(isNightAt(at(1, '18:30'))).toBe(true);
    expect(isNightAt(at(1, '05:29'))).toBe(true);
    expect(isNightAt(at(1, '05:30'))).toBe(false);
    expect(isNightAt(at(1, '12:00'))).toBe(false);
  });

  it('emits one time:hour per hour passed, at the scaled rate', () => {
    const { time, log, run } = setup('19:10');
    run(3 * 60); // to 22:10, in 6 real minutes
    expect(time.clock.minutes).toBeCloseTo(at(1, '22:10'), 4);
    const hours = log.filter(([type]) => type === 'time:hour').map(([, e]) => e);
    expect(hours).toEqual([
      { hour: 20, day: 1 },
      { hour: 21, day: 1 },
      { hour: 22, day: 1 },
    ]);
  });

  it('emits dusk with the night that begins, and dawn with the one that ends', () => {
    const { log, run, time } = setup('18:20');
    run(20);
    expect(log).toContainEqual(['time:dusk', { night: 1 }]);
    time.clock.release(BROADCAST_HOLD);
    time.set(at(2, '05:00'));
    log.length = 0;
    run(40);
    expect(log).toContainEqual(['time:dawn', { night: 1 }]);
    expect(log.filter(([type]) => type === 'time:dusk')).toEqual([]);
  });

  it('holds at 23:55 every night, emits time:held once, and passes midnight after the release', () => {
    const { time, log, run } = setup('23:30');
    run(60);
    expect(time.clock.minutes).toBe(at(1, '23:55'));
    expect(time.clock.holding).toBe(BROADCAST_HOLD);
    const held = log.filter(([type]) => type === 'time:held');
    expect(held).toEqual([['time:held', { id: BROADCAST_HOLD, minuteOfDay: parseHhmm('23:55') }]]);
    expect(log.some(([type]) => type === 'time:midnight')).toBe(false);

    time.clock.release(BROADCAST_HOLD);
    run(10);
    expect(log).toContainEqual(['time:midnight', { day: 2, night: 1 }]);
    expect(log).toContainEqual(['time:hour', { hour: 0, day: 2 }]);
    // The next night holds again.
    run(24 * 60);
    expect(time.clock.minutes).toBe(at(2, '23:55'));
    expect(log.filter(([type]) => type === 'time:held')).toHaveLength(2);
  });

  it('sets a time of day within the night it is: after midnight, 23:40 is the same night (P18.6)', () => {
    const { time } = setup('19:00');
    time.set(at(5, '00:03'));
    expect(time.night).toBe(4);
    time.setTimeOfDay(parseHhmm('23:40'));
    expect(time.clock.minutes).toBe(at(4, '23:40'));
    expect(time.night).toBe(4);
    time.setTimeOfDay(parseHhmm('01:00'));
    expect(time.clock.minutes).toBe(at(5, '01:00'));
    // By day, that day.
    time.set(at(5, '14:00'));
    time.setTimeOfDay(parseHhmm('16:00'));
    expect(time.clock.minutes).toBe(at(5, '16:00'));
  });

  it('reports a jump as time:set, without crossings, and holds when jumping onto 23:55', () => {
    const { time, log } = setup('19:00');
    time.setTimeOfDay(parseHhmm('23:55'));
    expect(log).toEqual([
      ['time:set', { minutes: at(1, '23:55'), day: 1, night: 1 }],
      ['time:held', { id: BROADCAST_HOLD, minuteOfDay: parseHhmm('23:55') }],
    ]);
    log.length = 0;
    time.set(at(3, '02:00'));
    expect(log).toEqual([['time:set', { minutes: at(3, '02:00'), day: 3, night: 2 }]]);
    expect(time.clock.holding).toBeNull();
  });

  it('stops while paused (no ticks) and while locked', () => {
    const { time, run } = setup('20:00');
    time.clock.lock('cutscene');
    run(30);
    expect(time.clock.minutes).toBe(at(1, '20:00'));
    time.clock.unlock('cutscene');
    run(30);
    expect(time.clock.minutes).toBeCloseTo(at(1, '20:30'), 4);
  });

  it('saves and restores the time through its slice', () => {
    const a = setup('21:47');
    const data = a.time.saveSlice.serialize();
    expect(a.time.saveSlice.schema.parse(data)).toEqual(data);
    expect(a.time.saveSlice.schema.safeParse({ minutes: 'noon' }).success).toBe(false);
    expect(a.time.saveSlice.schema.safeParse({ minutes: Number.NaN }).success).toBe(false);

    const b = setup('19:00');
    b.time.saveSlice.deserialize(data);
    expect(b.time.clock.minutes).toBe(at(1, '21:47'));
    expect(b.log).toContainEqual(['time:set', { minutes: at(1, '21:47'), day: 1, night: 1 }]);
    expect(a.time.saveSlice.key).toBe('clock');
  });
});
