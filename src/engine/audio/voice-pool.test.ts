import { describe, expect, it } from 'vitest';
import type { PooledVoice } from './voice-pool';
import { compareRank, createVoicePool, outranks } from './voice-pool';

const v = (priority: number, audibility = 1, startedS = 0): PooledVoice => ({
  priority,
  audibility,
  startedS,
});

describe('compareRank', () => {
  it('ranks by priority, then audibility, then age (older lower)', () => {
    expect(compareRank(v(1), v(2))).toBeLessThan(0);
    expect(compareRank(v(2, 0.1), v(2, 0.9))).toBeLessThan(0);
    expect(compareRank(v(2, 0.5, 1), v(2, 0.5, 3))).toBeLessThan(0);
    expect(compareRank(v(2, 0.5, 3), v(2, 0.5, 3))).toBe(0);
  });
});

describe('outranks', () => {
  it('lets a higher priority in regardless of audibility', () => {
    expect(outranks(v(5, 0.01), v(4, 1))).toBe(true);
    expect(outranks(v(4, 1), v(5, 0.01))).toBe(false);
  });

  it('lets an equal priority in when at least as audible (the newest of equals wins)', () => {
    expect(outranks(v(3, 0.5), v(3, 0.5))).toBe(true);
    expect(outranks(v(3, 0.6), v(3, 0.5))).toBe(true);
    expect(outranks(v(3, 0.4), v(3, 0.5))).toBe(false);
  });
});

describe('createVoicePool', () => {
  it('admits into free slots until full', () => {
    const pool = createVoicePool<PooledVoice>(3);
    expect(pool.admit(v(1))).toBeNull();
    expect(pool.admit(v(1))).toBeNull();
    expect(pool.admit(v(1))).toBeNull();
    expect(pool.size).toBe(3);
  });

  it('steals the lowest-priority voice for a higher-priority one', () => {
    const pool = createVoicePool<PooledVoice>(3);
    const low = v(1);
    pool.admit(v(5));
    pool.admit(low);
    pool.admit(v(3));
    const footstep = v(4);
    expect(pool.admit(footstep)).toBe(low);
    expect(pool.voices).toContain(footstep);
    expect(pool.voices).not.toContain(low);
    expect(pool.size).toBe(3);
  });

  it('refuses a voice that every playing voice outranks', () => {
    const pool = createVoicePool<PooledVoice>(2);
    pool.admit(v(5));
    pool.admit(v(5));
    const quiet = v(2);
    expect(pool.admit(quiet)).toBe(quiet);
    expect(pool.voices).not.toContain(quiet);
  });

  it('among equal priorities steals the least audible, then the oldest', () => {
    const pool = createVoicePool<PooledVoice>(3);
    const far = v(2, 0.1, 5);
    pool.admit(v(2, 0.8, 1));
    pool.admit(far);
    pool.admit(v(2, 0.8, 2));
    expect(pool.admit(v(2, 0.5, 6))).toBe(far);

    const pool2 = createVoicePool<PooledVoice>(2);
    const oldest = v(2, 0.5, 1);
    pool2.admit(v(2, 0.5, 4));
    pool2.admit(oldest);
    expect(pool2.admit(v(2, 0.5, 9))).toBe(oldest);
  });

  it('sees audibility change after admission (the spatial system updates it)', () => {
    const pool = createVoicePool<PooledVoice>(2);
    const a = v(2, 0.9, 1);
    const b = v(2, 0.9, 2);
    pool.admit(a);
    pool.admit(b);
    b.audibility = 0.05; // walked away from it
    expect(pool.admit(v(2, 0.5, 3))).toBe(b);
  });

  it('frees a slot on remove and ignores unknown voices', () => {
    const pool = createVoicePool<PooledVoice>(2);
    const a = v(1);
    const b = v(1);
    pool.admit(a);
    pool.admit(b);
    pool.remove(a);
    pool.remove(a);
    pool.remove(v(9));
    expect(pool.size).toBe(1);
    expect(pool.voices).toEqual([b]);
    expect(pool.admit(v(1))).toBeNull();
  });

  it('rejects a capacity that is not a positive integer', () => {
    expect(() => createVoicePool(0)).toThrow();
    expect(() => createVoicePool(2.5)).toThrow();
  });
});
