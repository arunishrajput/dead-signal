import { NOISE_TUNING } from '@content/tuning/noise';
import { PLAYER_TUNING } from '@content/tuning/player';
import { describe, expect, it } from 'vitest';
import { jumpSpeed } from './movement';
import { landingNoiseM, movementNoiseM, surfaceFactor } from './noise';
import { canSprintWith, createStamina, tickStamina } from './stamina';

const { stamina: S, move } = PLAYER_TUNING;
const DT = 1 / 60;

/** Runs the stamina for `seconds` and returns it. */
function run(stamina: ReturnType<typeof createStamina>, sprinting: boolean, seconds: number) {
  for (let i = 0; i < Math.round(seconds / DT); i++) tickStamina(stamina, sprinting, DT, S);
  return stamina;
}

describe('stamina', () => {
  it('drains 14/s while sprinting and exhausts below 10', () => {
    const s = run(createStamina(S), true, 1);
    expect(s.value).toBeCloseTo(86, 0);
    expect(s.exhausted).toBe(false);
    // 100 → <10 takes 90/14 ≈ 6.43 s of sprinting.
    run(s, true, 5.3);
    expect(s.exhausted).toBe(false);
    run(s, true, 0.2);
    expect(s.exhausted).toBe(true);
    expect(canSprintWith(s)).toBe(false);
  });

  it('waits 1.2 s before regenerating at 9/s', () => {
    const s = run(createStamina(S), true, 2);
    const drained = s.value;
    run(s, false, 1.1);
    expect(s.value).toBe(drained);
    run(s, false, 1.1);
    expect(s.value).toBeCloseTo(drained + 9 * 1, 0);
  });

  it('stays exhausted until 35, then sprints again', () => {
    const s = run(createStamina(S), true, 7);
    expect(s.exhausted).toBe(true);
    // From 2: a 1.2 s delay, then (35 − 2) / 9 ≈ 3.7 s.
    run(s, false, 4.6);
    expect(s.exhausted).toBe(true);
    run(s, false, 0.4);
    expect(s.exhausted).toBe(false);
    expect(s.value).toBeGreaterThanOrEqual(35);
    expect(canSprintWith(s)).toBe(true);
  });

  it('never leaves [0, max]', () => {
    const s = run(createStamina(S), true, 20);
    expect(s.value).toBe(0);
    run(s, false, 60);
    expect(s.value).toBe(S.max);
  });
});

describe('noise', () => {
  it('uses the GDD radii at the GDD speeds', () => {
    expect(movementNoiseM(0, 'standing', move, NOISE_TUNING)).toBe(0);
    expect(movementNoiseM(move.crouchMps, 'crouching', move, NOISE_TUNING)).toBe(1.5);
    expect(movementNoiseM(move.walkMps, 'standing', move, NOISE_TUNING)).toBe(4);
    expect(movementNoiseM(move.sprintMps, 'standing', move, NOISE_TUNING)).toBe(16);
  });

  it('scales smoothly in between (analog sticks, accelerating)', () => {
    const half = movementNoiseM(move.walkMps / 2, 'standing', move, NOISE_TUNING);
    expect(half).toBeCloseTo(2);
    const mid = movementNoiseM((move.walkMps + move.sprintMps) / 2, 'standing', move, NOISE_TUNING);
    expect(mid).toBeCloseTo(10);
  });

  it('applies surface multipliers and the weather mask', () => {
    expect(surfaceFactor('tin', NOISE_TUNING)).toBe(2);
    expect(surfaceFactor('carpet', NOISE_TUNING)).toBe(0.5);
    expect(surfaceFactor('puddle', NOISE_TUNING, NOISE_TUNING.rainMask)).toBeCloseTo(1.05);
  });

  it('makes a jump landing 8 m, ignores step-downs and caps big drops', () => {
    const jumpLand = jumpSpeed(PLAYER_TUNING.jump.apexM, PLAYER_TUNING.gravityMps2);
    expect(landingNoiseM(jumpLand, jumpLand, NOISE_TUNING)).toBeCloseTo(8);
    expect(landingNoiseM(1, jumpLand, NOISE_TUNING)).toBe(0);
    expect(landingNoiseM(30, jumpLand, NOISE_TUNING)).toBe(12);
  });
});
