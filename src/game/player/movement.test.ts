import { PLAYER_TUNING } from '@content/tuning/player';
import { describe, expect, it } from 'vitest';
import type { JumpTimers, Vec2 } from './movement';
import {
  accelerate,
  canSprint,
  capsuleFor,
  clipVelocity,
  eyeHeightFor,
  fall,
  jumpSpeed,
  moveVector,
  tickJump,
  topSpeed,
  worldMove,
} from './movement';

const { move, jump, body, gravityMps2, maxFallMps } = PLAYER_TUNING;
const DT = 1 / 60;
const NO_STICK: Vec2 = { x: 0, y: 0 };

/** Seconds until `v` reaches `wish` (within 1 mm/s), stepping at 60 Hz. */
function timeToReach(v: Vec2, wish: Vec2, grounded = true): number {
  let t = 0;
  while (Math.hypot(wish.x - v.x, wish.y - v.y) > 1e-3 && t < 10) {
    accelerate(v, wish, grounded, true, move, DT);
    t += DT;
  }
  return t;
}

describe('moveVector', () => {
  it('gives unit length for keys, diagonals included', () => {
    const out = { x: 0, y: 0 };
    moveVector(1, 0, 1, 0, NO_STICK, out);
    expect(Math.hypot(out.x, out.y)).toBeCloseTo(1);
    expect(out.x).toBeCloseTo(out.y);
    moveVector(1, 1, 0, 0, NO_STICK, out);
    expect(out).toEqual({ x: 0, y: 0 });
  });

  it('keeps a partly tilted stick partial (analog speed on a gamepad)', () => {
    const out = moveVector(0, 0, 0, 0, { x: 0, y: 0.5 }, { x: 0, y: 0 });
    expect(out.y).toBeCloseTo(0.5);
  });
});

describe('speeds', () => {
  it('uses the GDD walk, sprint and crouch speeds', () => {
    expect(topSpeed('standing', false, move)).toBe(1.6);
    expect(topSpeed('standing', true, move)).toBe(5.2);
    expect(topSpeed('crouching', true, move)).toBe(0.9);
  });

  it('sprints only standing and moving mostly forward', () => {
    expect(canSprint('standing', 1, move)).toBe(true);
    expect(canSprint('standing', 0.2, move)).toBe(false);
    expect(canSprint('standing', -1, move)).toBe(false);
    expect(canSprint('crouching', 1, move)).toBe(false);
  });
});

describe('worldMove', () => {
  it('maps forward to −z and right to +x at yaw 0', () => {
    const out = { x: 0, y: 0 };
    worldMove({ x: 0, y: 1 }, 0, out);
    expect(out.x).toBeCloseTo(0);
    expect(out.y).toBeCloseTo(-1);
    worldMove({ x: 1, y: 0 }, 0, out);
    expect(out.x).toBeCloseTo(1);
    expect(out.y).toBeCloseTo(0);
  });

  it('turns left with positive yaw: forward becomes −x at 90°', () => {
    const out = worldMove({ x: 0, y: 1 }, Math.PI / 2, { x: 0, y: 0 });
    expect(out.x).toBeCloseTo(-1);
    expect(out.y).toBeCloseTo(0);
  });
});

describe('accelerate', () => {
  it('reaches walk speed in walk/accel and sprint speed in sprint/accel', () => {
    expect(timeToReach({ x: 0, y: 0 }, { x: 0, y: -1.6 })).toBeCloseTo(1.6 / 9, 1);
    expect(timeToReach({ x: 0, y: 0 }, { x: 0, y: -5.2 })).toBeCloseTo(5.2 / 9, 1);
  });

  it('brakes with the stronger deceleration', () => {
    expect(timeToReach({ x: 0, y: -5.2 }, { x: 0, y: 0 })).toBeCloseTo(5.2 / 12, 1);
    // Sprint to walk is braking too.
    expect(timeToReach({ x: 0, y: -5.2 }, { x: 0, y: -1.6 })).toBeCloseTo(3.6 / 12, 1);
  });

  it('never overshoots the wished velocity', () => {
    const v = { x: 0, y: -1.55 };
    accelerate(v, { x: 0, y: -1.6 }, true, true, move, DT);
    expect(v.y).toBe(-1.6);
  });

  it('keeps momentum in the air without input and steers slowly with it', () => {
    const v = { x: 3, y: 0 };
    accelerate(v, { x: 0, y: 0 }, false, false, move, DT);
    expect(v).toEqual({ x: 3, y: 0 });
    accelerate(v, { x: 0, y: -1.6 }, false, true, move, DT);
    const change = Math.hypot(v.x - 3, v.y);
    expect(change).toBeCloseTo(move.accelMps2 * move.airControl * DT);
  });
});

describe('jump and fall', () => {
  it('peaks at the GDD apex at a 60 Hz step', () => {
    let y = 0;
    let vy = jumpSpeed(jump.apexM, gravityMps2);
    let peak = 0;
    const step = { dy: 0, vy: 0 };
    for (let i = 0; i < 120 && (vy > 0 || y > 0); i++) {
      fall(vy, gravityMps2, maxFallMps, DT, step);
      y += step.dy;
      vy = step.vy;
      peak = Math.max(peak, y);
    }
    expect(peak).toBeCloseTo(0.9, 2);
  });

  it('caps the fall speed', () => {
    const step = fall(-39.95, gravityMps2, maxFallMps, DT, { dy: 0, vy: 0 });
    expect(step.vy).toBe(-maxFallMps);
    expect(step.dy).toBeGreaterThanOrEqual(-maxFallMps * DT);
  });
});

describe('tickJump', () => {
  const timers = (): JumpTimers => ({ coyoteS: 0, bufferS: 0 });

  it('jumps on the ground when pressed', () => {
    const t = timers();
    t.bufferS = jump.bufferS;
    expect(tickJump(t, true, jump.coyoteS, DT)).toBe(true);
    expect(t).toEqual({ coyoteS: 0, bufferS: 0 });
  });

  it('allows a jump within coyote time after leaving the ground, not after', () => {
    const t = timers();
    tickJump(t, true, jump.coyoteS, DT);
    for (let i = 0; i < 5; i++) tickJump(t, false, jump.coyoteS, DT); // 83 ms airborne
    t.bufferS = jump.bufferS;
    expect(tickJump(t, false, jump.coyoteS, DT)).toBe(true);

    const late = timers();
    tickJump(late, true, jump.coyoteS, DT);
    for (let i = 0; i < 7; i++) tickJump(late, false, jump.coyoteS, DT); // 117 ms
    late.bufferS = jump.bufferS;
    expect(tickJump(late, false, jump.coyoteS, DT)).toBe(false);
  });

  it('fires a jump buffered shortly before landing, and drops an older one', () => {
    const t = timers();
    t.bufferS = jump.bufferS;
    for (let i = 0; i < 4; i++) expect(tickJump(t, false, jump.coyoteS, DT)).toBe(false);
    expect(tickJump(t, true, jump.coyoteS, DT)).toBe(true);

    const stale = timers();
    stale.bufferS = jump.bufferS;
    for (let i = 0; i < 7; i++) tickJump(stale, false, jump.coyoteS, DT);
    expect(tickJump(stale, true, jump.coyoteS, DT)).toBe(false);
  });
});

describe('clipVelocity', () => {
  it('removes only the part moving into the wall', () => {
    const v = { x: 1, y: -1 };
    clipVelocity(v, 0, 1); // wall facing +z, moving −z into it
    expect(v.x).toBeCloseTo(1);
    expect(v.y).toBeCloseTo(0);
    const away = { x: 0, y: 2 };
    clipVelocity(away, 0, 1);
    expect(away).toEqual({ x: 0, y: 2 });
  });
});

describe('capsule', () => {
  it('matches the GDD body sizes with feet at the bottom', () => {
    const standing = capsuleFor('standing', body);
    expect(standing.halfHeight * 2 + body.radiusM * 2).toBeCloseTo(1.75);
    expect(standing.centerY).toBeCloseTo(0.875);
    const crouching = capsuleFor('crouching', body);
    expect(crouching.halfHeight * 2 + body.radiusM * 2).toBeCloseTo(1.15);
    expect(eyeHeightFor('crouching', body)).toBe(1.05);
    // Crouched, the player fits under the greybox tunnel's 1.4 m ceiling; standing doesn't.
    expect(body.crouchHeightM).toBeLessThan(1.4);
    expect(body.standingHeightM).toBeGreaterThan(1.4);
  });
});
