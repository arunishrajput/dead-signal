import { describe, expect, it } from 'vitest';
import type { HeadTurn } from './look';
import { clampLook, followHead, lookAngles } from './look';

const DEG = Math.PI / 180;
const limits = {
  yawLimitRad: 75 * DEG,
  pitchUpRad: 35 * DEG,
  pitchDownRad: 45 * DEG,
  wrongYawRad: 165 * DEG,
  wrongPitchRad: 70 * DEG,
};
const follow = { followPerS: 7, snapFrom: 0.6, snapErrorRad: 25 * DEG };

describe('look-at', () => {
  it('measures yaw from the facing (left positive) and pitch from the horizon', () => {
    const out: HeadTurn = { yaw: 0, pitch: 0 };
    // Facing −Z (yaw 0); a target to the left (−X) and level.
    lookAngles(0, -1, 0, 0, out);
    expect(out.yaw).toBeCloseTo(90 * DEG, 9);
    expect(out.pitch).toBeCloseTo(0, 9);
    lookAngles(0, 0, 1, -1, out);
    expect(out.yaw).toBeCloseTo(0, 9);
    expect(out.pitch).toBeCloseTo(45 * DEG, 9);
    // Behind, facing +X (yaw −90°): the target at −X is straight behind.
    lookAngles(-90 * DEG, -1, 0, 0, out);
    expect(Math.abs(out.yaw)).toBeCloseTo(180 * DEG, 9);
  });

  it('keeps a calm head within the natural limits', () => {
    const behind = clampLook({ yaw: 170 * DEG, pitch: -80 * DEG }, limits, 0.3);
    expect(behind.yaw).toBeCloseTo(75 * DEG, 9);
    expect(behind.pitch).toBeCloseTo(-45 * DEG, 9);
    const up = clampLook({ yaw: -10 * DEG, pitch: 60 * DEG }, limits, 0);
    expect(up.yaw).toBeCloseTo(-10 * DEG, 9);
    expect(up.pitch).toBeCloseTo(35 * DEG, 9);
  });

  it('lets a wrong head turn past anything natural', () => {
    const wrong = clampLook({ yaw: 170 * DEG, pitch: 80 * DEG }, limits, 1);
    expect(wrong.yaw).toBeCloseTo(165 * DEG, 9);
    expect(wrong.pitch).toBeCloseTo(70 * DEG, 9);
    const half = clampLook({ yaw: 170 * DEG, pitch: 0 }, limits, 0.8);
    expect(half.yaw).toBeCloseTo(120 * DEG, 9);
  });

  it('follows smoothly while calm, the same at any frame rate', () => {
    const target = { yaw: 60 * DEG, pitch: 0 };
    const at60: HeadTurn = { yaw: 0, pitch: 0 };
    const at144: HeadTurn = { yaw: 0, pitch: 0 };
    for (let k = 0; k < 30; k++) followHead(at60, target, follow, 0.2, 1 / 60);
    for (let k = 0; k < 72; k++) followHead(at144, target, follow, 0.2, 1 / 144);
    expect(at60.yaw).toBeGreaterThan(0.9 * target.yaw);
    expect(at60.yaw).toBeLessThan(target.yaw);
    expect(at144.yaw).toBeCloseTo(at60.yaw, 9);
  });

  it('holds a wrong head, then snaps the whole way once far enough off', () => {
    const head: HeadTurn = { yaw: 0, pitch: 0 };
    expect(followHead(head, { yaw: 20 * DEG, pitch: 0 }, follow, 0.9, 1 / 60)).toBe(false);
    expect(head.yaw).toBe(0);
    expect(followHead(head, { yaw: 140 * DEG, pitch: 0 }, follow, 0.9, 1 / 60)).toBe(true);
    expect(head.yaw).toBeCloseTo(140 * DEG, 9);
  });
});
