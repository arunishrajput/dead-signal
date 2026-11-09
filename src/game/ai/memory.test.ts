import type { AwarenessTuning } from '@engine/ai/perception';
import { describe, expect, it } from 'vitest';
import type { HeardNoise } from './memory';
import { createCreatureMemory, DEFAULT_HEARD_CAPACITY, remember, updateAwareness } from './memory';

const AWARENESS: AwarenessTuning = {
  sightGainPerS: 0.5,
  distanceFalloffPow: 1,
  distanceFloor: 0.2,
  hearingImpulse: 0.35,
  holdS: 4,
  decayPerS: 0.1,
  suspicious: 0.3,
  alerted: 0.75,
};

const noise = (): HeardNoise => ({ x: 0, y: 0, z: 0, strength: 0, atS: 0 });

describe('creature memory', () => {
  it('starts calm, knowing nothing', () => {
    const m = createCreatureMemory();
    expect(m).toMatchObject({ awareness: 0, level: 0, lastKnown: null });
    expect(m.sinceStimulusS).toBe(Number.POSITIVE_INFINITY);
    expect(m.lastSeenAtS).toBe(Number.NEGATIVE_INFINITY);
    expect(m.heard.count).toBe(0);
    expect(m.heard.latest(noise())).toBe(false);
    expect(m.seenEntering.size).toBe(0);
  });

  it('remembers the last known place and how she knows it', () => {
    const m = createCreatureMemory();
    remember(m, 'heard', 1, 2, 3, 10);
    expect(m.lastKnown).toEqual({ x: 1, y: 2, z: 3, atS: 10, kind: 'heard' });
    expect(m.lastSeenAtS).toBe(Number.NEGATIVE_INFINITY);
    const known = m.lastKnown;
    remember(m, 'seen', 4, 5, 6, 12);
    expect(m.lastKnown).toEqual({ x: 4, y: 5, z: 6, atS: 12, kind: 'seen' });
    expect(m.lastSeenAtS).toBe(12);
    // The same object, updated in place (no allocation per sighting).
    expect(m.lastKnown).toBe(known);
  });

  it('does not let older news overwrite a fresher place', () => {
    const m = createCreatureMemory();
    remember(m, 'seen', 4, 5, 6, 12);
    remember(m, 'told', 0, 0, 0, 8);
    expect(m.lastKnown).toEqual({ x: 4, y: 5, z: 6, atS: 12, kind: 'seen' });
    remember(m, 'told', 7, 0, 7, 12);
    expect(m.lastKnown?.kind).toBe('told');
    // An older sighting doesn't move lastSeenAtS back.
    remember(m, 'seen', 0, 0, 0, 3);
    expect(m.lastSeenAtS).toBe(12);
  });

  it('keeps the last N noises, newest first', () => {
    const m = createCreatureMemory(3);
    for (let i = 1; i <= 5; i++) m.heard.push(i, 0, -i, i / 10, i);
    expect(m.heard.count).toBe(3);
    const out = noise();
    expect(m.heard.latest(out)).toBe(true);
    expect(out).toEqual({ x: 5, y: 0, z: -5, strength: 0.5, atS: 5 });
    const order: number[] = [];
    for (let i = 0; m.heard.at(i, out); i++) order.push(out.atS);
    expect(order).toEqual([5, 4, 3]);
    expect(m.heard.at(-1, out)).toBe(false);
  });

  it('remembers eight noises by default', () => {
    const m = createCreatureMemory();
    for (let i = 0; i < 20; i++) m.heard.push(i, 0, 0, 1, i);
    expect(m.heard.count).toBe(DEFAULT_HEARD_CAPACITY);
    expect(DEFAULT_HEARD_CAPACITY).toBe(8);
  });

  it('remembers the hide spots she saw the player enter', () => {
    const m = createCreatureMemory();
    m.seenEntering.set('poi:haveli/hide:almirah-1', 42);
    expect(m.seenEntering.get('poi:haveli/hide:almirah-1')).toBe(42);
  });

  it('forgets everything on reset (despawn)', () => {
    const m = createCreatureMemory();
    remember(m, 'seen', 1, 1, 1, 5);
    m.heard.push(1, 1, 1, 1, 5);
    m.seenEntering.set('a', 1);
    updateAwareness(m, AWARENESS, 1, 1, 1);
    m.reset();
    expect(m).toMatchObject({ awareness: 0, level: 0, lastKnown: null });
    expect(m.sinceStimulusS).toBe(Number.POSITIVE_INFINITY);
    expect(m.lastSeenAtS).toBe(Number.NEGATIVE_INFINITY);
    expect(m.heard.count).toBe(0);
    expect(m.seenEntering.size).toBe(0);
  });

  it('rejects a heard capacity that is not a positive integer', () => {
    expect(() => createCreatureMemory(0)).toThrow();
  });
});

describe('updateAwareness', () => {
  it('rises to suspicious, then alerted, under steady sight', () => {
    const m = createCreatureMemory();
    const levels: number[] = [];
    for (let i = 0; i < 20; i++) levels.push(updateAwareness(m, AWARENESS, 1, 0, 0.1));
    // 0.5 a second: suspicious at 0.6 s, alerted at 1.5 s.
    expect(levels[4]).toBe(0);
    expect(levels[5]).toBe(1);
    expect(levels[13]).toBe(1);
    expect(levels[14]).toBe(2);
    expect(m.sinceStimulusS).toBe(0);
  });

  it('holds, then calms down through the hysteresis', () => {
    const m = createCreatureMemory();
    updateAwareness(m, AWARENESS, 0, 1, 0.1);
    updateAwareness(m, AWARENESS, 0, 1, 0.1);
    expect(m.awareness).toBeCloseTo(0.7, 6);
    expect(m.level).toBe(1);
    updateAwareness(m, AWARENESS, 0, 0.2, 0.1);
    expect(m.level).toBe(2);
    // Silence: held for 4 s, then 0.1 a second down.
    for (let i = 0; i < 40; i++) updateAwareness(m, AWARENESS, 0, 0, 0.1);
    expect(m.awareness).toBeCloseTo(0.77, 6);
    expect(m.sinceStimulusS).toBeCloseTo(4, 6);
    // Alerted down to 0.6, suspicious down to 0.24.
    for (let i = 0; i < 16; i++) updateAwareness(m, AWARENESS, 0, 0, 0.1);
    expect(m.level).toBe(2);
    for (let i = 0; i < 5; i++) updateAwareness(m, AWARENESS, 0, 0, 0.1);
    expect(m.level).toBe(1);
    for (let i = 0; i < 40; i++) updateAwareness(m, AWARENESS, 0, 0, 0.1);
    expect(m.level).toBe(0);
  });
});
