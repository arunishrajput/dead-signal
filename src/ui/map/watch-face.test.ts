import { describe, expect, it } from 'vitest';
import { fill, formatHhmm, handAngles, minuteStep } from './watch-face';

describe('formatHhmm', () => {
  it('pads hours and minutes', () => {
    expect(formatHhmm(0)).toBe('00:00');
    expect(formatHhmm(23 * 60 + 55)).toBe('23:55');
    expect(formatHhmm(9 * 60 + 5)).toBe('09:05');
  });

  it('wraps past midnight and drops fractions', () => {
    expect(formatHhmm(24 * 60 + 61.9)).toBe('01:01');
    expect(formatHhmm(-1)).toBe('23:59');
  });
});

describe('minuteStep', () => {
  it('moves the hands forward the short way through midnight', () => {
    expect(minuteStep(1439, 0)).toBe(1);
    expect(minuteStep(600, 615)).toBe(15);
  });

  it('turns them back for a clock set back', () => {
    expect(minuteStep(615, 600)).toBe(-15);
    expect(minuteStep(0, 1439)).toBe(-1);
  });
});

describe('handAngles', () => {
  it('points both hands at 12 at midnight and noon', () => {
    expect(handAngles(0)).toEqual({ hourDeg: 0, minuteDeg: 0 });
    expect(handAngles(720).hourDeg % 360).toBe(0);
    expect(handAngles(720).minuteDeg % 360).toBe(0);
  });

  it('puts 23:55 just shy of 12', () => {
    const { hourDeg, minuteDeg } = handAngles(23 * 60 + 55);
    expect(hourDeg % 360).toBeCloseTo(357.5);
    expect(minuteDeg % 360).toBe(330);
  });
});

describe('fill', () => {
  it('replaces placeholders and blanks unknown ones', () => {
    expect(fill('Watch: {time}', { time: '22:00' })).toBe('Watch: 22:00');
    expect(fill('{a} of {b}{c}', { a: 1, b: 15 })).toBe('1 of 15');
  });
});
