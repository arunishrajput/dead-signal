import { describe, expect, it } from 'vitest';
import {
  createClock,
  dayOf,
  formatHhmm,
  lastCrossing,
  MINUTES_PER_DAY,
  minuteOfDay,
  nextOccurrence,
  parseHhmm,
} from './clock';

const at = (day: number, hhmm: string): number => day * MINUTES_PER_DAY + parseHhmm(hhmm);

describe('clock helpers', () => {
  it('parses and formats HH:MM', () => {
    expect(parseHhmm('00:00')).toBe(0);
    expect(parseHhmm('23:55')).toBe(1435);
    expect(parseHhmm('18:30')).toBe(1110);
    expect(() => parseHhmm('24:00')).toThrow();
    expect(() => parseHhmm('7:30')).toThrow();
    expect(formatHhmm(at(3, '05:30') + 0.99)).toBe('05:30');
    expect(formatHhmm(-1)).toBe('23:59');
  });

  it('splits time into days and minutes of the day', () => {
    expect(dayOf(at(2, '23:59'))).toBe(2);
    expect(minuteOfDay(at(2, '23:59'))).toBe(1439);
    expect(dayOf(-1)).toBe(-1);
    expect(minuteOfDay(-1)).toBe(1439);
  });

  it('finds the next occurrence of a time of day', () => {
    const now = at(1, '20:00');
    expect(nextOccurrence(now, parseHhmm('23:55'))).toBe(at(1, '23:55'));
    expect(nextOccurrence(now, parseHhmm('05:30'))).toBe(at(2, '05:30'));
    expect(nextOccurrence(now, parseHhmm('20:00'))).toBe(now);
    expect(nextOccurrence(now, parseHhmm('20:00'), false)).toBe(at(2, '20:00'));
  });

  it('finds crossings of a mark in (from, to]', () => {
    const mark = parseHhmm('00:00');
    expect(lastCrossing(at(1, '23:59'), at(2, '00:00'), mark)).toBe(at(2, '00:00'));
    expect(lastCrossing(at(2, '00:00'), at(2, '00:01'), mark)).toBeNull();
    expect(lastCrossing(at(1, '12:00'), at(4, '12:00'), mark)).toBe(at(4, '00:00'));
    expect(lastCrossing(at(4, '12:00'), at(1, '12:00'), mark)).toBeNull();
  });
});

describe('clock', () => {
  it('runs at its time scale: 1 game hour per 2 real minutes at 30', () => {
    const clock = createClock({ timeScale: 30, minutes: at(1, '18:30') });
    for (let i = 0; i < 120 * 60; i++) clock.advance(1 / 60);
    expect(clock.minutes).toBeCloseTo(at(1, '19:30'), 6);
    clock.timeScale = 60;
    clock.advance(60);
    expect(clock.minutes).toBeCloseTo(at(1, '20:30'), 6);
    clock.timeScale = 0;
    clock.advance(60);
    expect(clock.minutes).toBeCloseTo(at(1, '20:30'), 6);
    expect(clock.day).toBe(1);
    expect(formatHhmm(clock.minutes)).toBe('20:30');
  });

  it('rolls over midnight into the next day', () => {
    const clock = createClock({ timeScale: 60, minutes: at(1, '23:59') });
    clock.advance(2); // 2 game minutes
    expect(clock.day).toBe(2);
    expect(clock.minuteOfDay).toBeCloseTo(1, 6);
  });

  it('stops exactly at a hold and stays there until released', () => {
    const clock = createClock({ timeScale: 30, minutes: at(1, '23:50') });
    clock.hold('broadcast', parseHhmm('23:55'));
    expect(clock.holding).toBeNull();
    clock.advance(9.9); // 4.95 game minutes
    expect(clock.holding).toBeNull();
    clock.advance(1);
    expect(clock.minutes).toBe(at(1, '23:55'));
    expect(clock.holding).toBe('broadcast');
    for (let i = 0; i < 600; i++) clock.advance(1);
    expect(clock.minutes).toBe(at(1, '23:55'));
    clock.release('broadcast');
    expect(clock.holding).toBeNull();
    clock.advance(10);
    expect(clock.minutes).toBeCloseTo(at(1, '23:55') + 5, 6);
    // A one-off hold is gone once released.
    expect(clock.holds()).toEqual([]);
  });

  it('stops at a hold even when one big step would jump over it', () => {
    const clock = createClock({ timeScale: 3600, minutes: at(1, '20:00') });
    clock.hold('broadcast', parseHhmm('23:55'));
    clock.advance(10); // 10 game hours
    expect(clock.minutes).toBe(at(1, '23:55'));
    expect(clock.holding).toBe('broadcast');
  });

  it('re-arms a daily hold for the next day when released', () => {
    const clock = createClock({ timeScale: 60, minutes: at(1, '23:00') });
    clock.hold('broadcast', parseHhmm('23:55'), { daily: true });
    clock.advance(3600);
    expect(clock.minutes).toBe(at(1, '23:55'));
    clock.release('broadcast');
    expect(clock.holds()[0]?.at).toBe(at(2, '23:55'));
    clock.advance(60 * 60 * 25);
    expect(clock.minutes).toBe(at(2, '23:55'));
    expect(clock.holding).toBe('broadcast');
  });

  it('holds at once when the hold is at the current time', () => {
    const clock = createClock({ timeScale: 30, minutes: at(1, '23:55') });
    clock.hold('broadcast', parseHhmm('23:55'), { daily: true });
    expect(clock.holding).toBe('broadcast');
    clock.advance(1);
    expect(clock.minutes).toBe(at(1, '23:55'));
  });

  it('stops at the earliest of several holds', () => {
    const clock = createClock({ timeScale: 3600, minutes: at(1, '20:00') });
    clock.hold('late', parseHhmm('23:55'));
    clock.hold('early', parseHhmm('21:00'));
    clock.advance(10);
    expect(clock.holding).toBe('early');
    expect(clock.minutes).toBe(at(1, '21:00'));
    clock.release('early');
    clock.advance(10);
    expect(clock.holding).toBe('late');
  });

  it('re-arms holds after a jump, ignoring occurrences it jumped over', () => {
    const clock = createClock({ timeScale: 30, minutes: at(1, '20:00') });
    clock.hold('broadcast', parseHhmm('23:55'), { daily: true });
    clock.set(at(2, '00:30'));
    expect(clock.holding).toBeNull();
    expect(clock.holds()[0]?.at).toBe(at(2, '23:55'));
    clock.set(at(2, '23:55'));
    expect(clock.holding).toBe('broadcast');
    clock.set(at(2, '22:00'));
    expect(clock.holding).toBeNull();
  });

  it('freezes while any lock is held', () => {
    const clock = createClock({ timeScale: 30, minutes: at(1, '20:00') });
    clock.lock('cutscene');
    clock.lock('cutscene');
    clock.lock('memory');
    clock.advance(60);
    expect(clock.minutes).toBe(at(1, '20:00'));
    clock.unlock('cutscene');
    expect(clock.locked).toBe(true);
    expect(clock.locks()).toEqual(['memory']);
    clock.unlock('memory');
    clock.advance(60);
    expect(clock.minutes).toBeCloseTo(at(1, '20:30'), 6);
  });

  it('ignores releasing or unlocking unknown ids', () => {
    const clock = createClock({ timeScale: 30 });
    expect(() => {
      clock.release('nope');
      clock.unlock('nope');
    }).not.toThrow();
  });
});
