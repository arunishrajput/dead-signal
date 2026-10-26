import { describe, expect, it } from 'vitest';
import { benchmarkTier, percentile } from './benchmark';

const S = { budgetMs: 18, percentile: 0.9, oneStepFactor: 1.6 };
const frames = (ms: number, n = 300): number[] => Array.from({ length: n }, () => ms);

describe('percentile', () => {
  it('takes the nearest rank', () => {
    expect(percentile([5, 1, 4, 2, 3], 0.5)).toBe(3);
    expect(percentile([5, 1, 4, 2, 3], 1)).toBe(5);
    expect(percentile([], 0.9)).toBe(0);
  });
});

describe('benchmarkTier', () => {
  it('keeps the tier that holds the budget, and never steps up', () => {
    expect(benchmarkTier('high', frames(16.7), S)).toBe('high');
    expect(benchmarkTier('medium', frames(8.3), S)).toBe('medium');
  });

  it('steps one tier down a little over the budget, two well over, never below Low', () => {
    expect(benchmarkTier('high', frames(25), S)).toBe('medium');
    expect(benchmarkTier('high', frames(33.3), S)).toBe('low');
    expect(benchmarkTier('medium', frames(50), S)).toBe('low');
    expect(benchmarkTier('low', frames(50), S)).toBe('low');
  });

  it('forgives a few hitches below the percentile', () => {
    const run = frames(16.7);
    for (let i = 0; i < 20; i++) run[i * 15] = 80;
    expect(benchmarkTier('high', run, S)).toBe('high');
  });
});
