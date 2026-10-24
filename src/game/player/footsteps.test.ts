import { PLAYER_TUNING } from '@content/tuning/player';
import { describe, expect, it } from 'vitest';
import { footfallsBetween, strideLengthM } from './camera';
import type { Stance } from './movement';

const { move, strideM } = PLAYER_TUNING;

/** Footfalls in `seconds` at a constant speed, stepping the phase at 60 Hz like the controller. */
function footfalls(speedMps: number, stance: Stance, seconds: number): number {
  const dt = 1 / 60;
  let phase = 0;
  let count = 0;
  for (let i = 0; i < seconds * 60; i++) {
    const next = phase + (speedMps * dt) / strideLengthM(speedMps, stance, move, strideM);
    count += footfallsBetween(phase, next);
    phase = next;
  }
  return count;
}

describe('footsteps', () => {
  it('counts the whole numbers crossed', () => {
    expect(footfallsBetween(0.2, 0.9)).toBe(0);
    expect(footfallsBetween(0.9, 1.1)).toBe(1);
    expect(footfallsBetween(1.9, 4.05)).toBe(3);
    expect(footfallsBetween(2.5, 2.5)).toBe(0);
  });

  it('steps about 2.3 times a second walking, 3.4 sprinting and 2 crouching', () => {
    expect(footfalls(move.walkMps, 'standing', 10)).toBe(22); // 16 m / 0.7 m
    expect(footfalls(move.sprintMps, 'standing', 10)).toBe(33); // 52 m / 1.55 m
    expect(footfalls(move.crouchMps, 'crouching', 10)).toBe(20); // 9 m / 0.45 m
  });

  it('steps faster as speed rises, but with longer strides', () => {
    const rates = [1, 1.6, 2.5, 3.5, 4.5, 5.2].map((v) => footfalls(v, 'standing', 20) / 20);
    for (let i = 1; i < rates.length; i++) expect(rates[i]).toBeGreaterThan(rates[i - 1] ?? 0);
    expect(strideLengthM(4.5, 'standing', move, strideM)).toBeGreaterThan(
      strideLengthM(2.5, 'standing', move, strideM),
    );
  });

  it('makes no footfalls standing still', () => {
    expect(footfalls(0, 'standing', 5)).toBe(0);
  });
});
