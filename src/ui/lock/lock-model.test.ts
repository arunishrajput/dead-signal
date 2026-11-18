import { describe, expect, it } from 'vitest';
import { initialWheels, numeral, select, turn } from './lock-model';

describe('a combination lock’s wheels (P17.1)', () => {
  it('start at zero with the first wheel in hand', () => {
    expect(initialWheels(4)).toEqual({ digits: [0, 0, 0, 0], at: 0 });
  });

  it('turn the wheel in hand, wrapping both ways', () => {
    let w = initialWheels(4);
    w = turn(w, -1);
    expect(w.digits).toEqual([9, 0, 0, 0]);
    w = turn(w, 2);
    expect(w.digits).toEqual([1, 0, 0, 0]);
    w = turn(w, 11, 2);
    expect(w).toEqual({ digits: [1, 0, 1, 0], at: 2 });
  });

  it('move the hand between wheels, stopping at the ends', () => {
    let w = initialWheels(3);
    w = select(w, -1);
    expect(w.at).toBe(0);
    w = select(select(select(w, 1), 1), 1);
    expect(w.at).toBe(2);
  });

  it('print digits in the lock’s numerals', () => {
    expect([1, 9, 0, 2].map((d) => numeral(d, 'devanagari')).join('')).toBe('१९०२');
    expect(numeral(7, 'latin')).toBe('7');
  });
});
