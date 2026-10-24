import { CAMERA_TUNING } from '@content/tuning/camera';
import { PLAYER_TUNING } from '@content/tuning/player';
import { describe, expect, it } from 'vitest';
import type { BobAmplitude, BobOffset, Spring } from './camera';
import {
  bobAmplitude,
  bobOffset,
  kickLanding,
  leanPose,
  smoothToward,
  stepSpring,
  strideLengthM,
} from './camera';

const { move, strideM } = PLAYER_TUNING;
const { bob, landing, lean } = CAMERA_TUNING;
const amp = (): BobAmplitude => ({ vertical: 0, lateral: 0, rollRad: 0 });
const off = (): BobOffset => ({ y: 0, x: 0, rollRad: 0 });

describe('stride', () => {
  it('uses the gait step lengths at the gait speeds and blends between', () => {
    expect(strideLengthM(0.9, 'crouching', move, strideM)).toBe(0.45);
    expect(strideLengthM(1.6, 'standing', move, strideM)).toBe(0.7);
    expect(strideLengthM(5.2, 'standing', move, strideM)).toBe(1.55);
    const mid = strideLengthM(3.4, 'standing', move, strideM);
    expect(mid).toBeGreaterThan(0.7);
    expect(mid).toBeLessThan(1.55);
  });

  it('walks about 2.3 steps a second and sprints about 3.4', () => {
    expect(1.6 / strideLengthM(1.6, 'standing', move, strideM)).toBeCloseTo(2.29, 1);
    expect(5.2 / strideLengthM(5.2, 'standing', move, strideM)).toBeCloseTo(3.35, 1);
  });
});

describe('head-bob', () => {
  it('is lowest at each footfall and level halfway between', () => {
    const a = bobAmplitude(1.6, 'standing', move, bob, amp());
    expect(bobOffset(3, a, 1, off()).y).toBeCloseTo(-bob.verticalM.walk);
    expect(bobOffset(3.5, a, 1, off()).y).toBeCloseTo(0);
  });

  it('sways to alternate sides on alternate steps', () => {
    const a = bobAmplitude(1.6, 'standing', move, bob, amp());
    expect(bobOffset(0.5, a, 1, off()).x).toBeCloseTo(bob.lateralM.walk);
    expect(bobOffset(1.5, a, 1, off()).x).toBeCloseTo(-bob.lateralM.walk);
  });

  it('grows with speed and vanishes at weight 0 (Reduce Motion)', () => {
    const walk = bobAmplitude(1.6, 'standing', move, bob, amp()).vertical;
    const sprint = bobAmplitude(5.2, 'standing', move, bob, amp()).vertical;
    expect(sprint).toBeGreaterThan(walk);
    expect(bobAmplitude(0, 'standing', move, bob, amp()).vertical).toBe(0);
    const zero = bobOffset(2.3, bobAmplitude(5.2, 'standing', move, bob, amp()), 0, off());
    expect(Math.abs(zero.y) + Math.abs(zero.x) + Math.abs(zero.rollRad)).toBe(0);
  });
});

describe('frame-rate independence', () => {
  it('smooths to the same value at 30, 60 and 120 FPS', () => {
    const at = (hz: number): number => {
      let v = 0;
      for (let i = 0; i < hz; i++) v = smoothToward(v, 1, 0.25, 1 / hz);
      return v;
    };
    expect(at(30)).toBeCloseTo(at(60), 10);
    expect(at(120)).toBeCloseTo(at(60), 10);
  });

  it('springs the landing dip to its depth and back, the same at any step', () => {
    const run = (hz: number, seconds: number): { min: number; end: number } => {
      const s: Spring = { x: 0, v: 0 };
      kickLanding(s, 4.2, landing, 1);
      let min = 0;
      for (let i = 0; i < hz * seconds; i++) {
        stepSpring(s, landing.springRadPerS, 1 / hz);
        min = Math.min(min, s.x);
      }
      return { min, end: s.x };
    };
    const at120 = run(120, 1);
    expect(at120.min).toBeCloseTo(-Math.min(landing.maxDipM, 4.2 * landing.dipPerMps), 2);
    expect(Math.abs(at120.end)).toBeLessThan(1e-3);
    expect(run(30, 0.5).end).toBeCloseTo(run(120, 0.5).end, 8);
  });
});

describe('lean', () => {
  it('tips the eye sideways about the pivot and rolls the view', () => {
    const right = leanPose(1, 1.62, lean, { x: 0, y: 0, rollRad: 0 });
    const arm = 1.62 - lean.pivotM;
    expect(right.x).toBeCloseTo(Math.sin((12 * Math.PI) / 180) * arm);
    expect(right.y).toBeLessThan(0);
    expect(right.rollRad).toBeCloseTo((-12 * Math.PI) / 180);
    const left = leanPose(-1, 1.62, lean, { x: 0, y: 0, rollRad: 0 });
    expect(left.x).toBeCloseTo(-right.x);
    expect(leanPose(0, 1.62, lean, { x: 0, y: 0, rollRad: 0 }).x).toBe(0);
  });
});
