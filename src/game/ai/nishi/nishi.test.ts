import { NISHI_TUNING as T } from '@content/tuning/nishi';
import { describe, expect, it } from 'vitest';
import type { NishiCall, NishiViewer } from './nishi';
import { breaksRule, createNishiState, offFacing, startNishi, stepNishi } from './nishi';

const DEG = Math.PI / 180;
/** A point `d` m off, `deg` round from the facing (yaw 0 faces −z, positive turns left). */
const at = (v: NishiViewer, deg: number, d: number): { x: number; z: number } => {
  const b = v.yawRad + deg * DEG;
  return { x: v.x - Math.sin(b) * d, z: v.z - Math.cos(b) * d };
};
const call = (v: NishiViewer, deg: number, d: number): NishiCall => ({
  ...at(v, deg, d),
  atS: 0,
  distM: d,
});

let seed = 7;
const rand = (): number => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};

describe('the Nishi’s rule (GDD §7.9)', () => {
  const v: NishiViewer = { x: 3, z: -4, yawRad: 0.8 };

  it('measures the angle off the facing', () => {
    const p = at(v, 50, 9);
    expect(offFacing(v, p.x, p.z) / DEG).toBeCloseTo(50, 6);
    const q = at(v, -170, 9);
    expect(offFacing(v, q.x, q.z) / DEG).toBeCloseTo(170, 6);
  });

  it('is broken by looking within ±50° of the call, not at 51°', () => {
    expect(breaksRule(v, call(v, 49.9, 9), T)).toBe(true);
    expect(breaksRule(v, call(v, -49.9, 9), T)).toBe(true);
    expect(breaksRule(v, call(v, 51, 9), T)).toBe(false);
    expect(breaksRule(v, call(v, 180, 9), T)).toBe(false);
  });

  it('is broken by closing 1.5 m on the call, not 1.4 m', () => {
    const c = call(v, 150, 9);
    const toward = (m: number): NishiViewer => {
      const d = Math.hypot(c.x - v.x, c.z - v.z);
      return { x: v.x + ((c.x - v.x) / d) * m, z: v.z + ((c.z - v.z) / d) * m, yawRad: v.yawRad };
    };
    expect(breaksRule(toward(1.4), c, T)).toBe(false);
    expect(breaksRule(toward(1.5), c, T)).toBe(true);
  });
});

describe('a call sequence', () => {
  const start = (third = false) => {
    const s = createNishiState();
    const v: NishiViewer = { x: 0, z: 0, yawRad: 0 };
    expect(startNishi(s, v, 'sharda', T, rand, 0, third)).toBe(true);
    return { s, v };
  };

  it('calls from behind or to the side, 6–12 m off, then again closer 3–5 s later', () => {
    for (let k = 0; k < 50; k++) {
      const { s, v } = start();
      const first = s.calls[0] as NishiCall;
      expect(first.distM).toBeGreaterThanOrEqual(T.firstM[0]);
      expect(first.distM).toBeLessThanOrEqual(T.firstM[1]);
      // 100–260° round from the facing is at least 100° off it, wherever it falls.
      expect(offFacing(v, first.x, first.z) / DEG).toBeGreaterThanOrEqual(T.offDeg[0] - 1e-6);
      let calledAt = -1;
      for (let t = 0.1; t < 6; t += 0.1) {
        if (stepNishi(s, v, false, T, rand, t) === 'called') {
          calledAt = t;
          break;
        }
      }
      expect(calledAt).toBeGreaterThanOrEqual(T.gapS[0] - 0.1);
      expect(calledAt).toBeLessThanOrEqual(T.gapS[1] + 0.1);
      const second = s.calls[1] as NishiCall;
      expect(second.distM).toBeLessThanOrEqual(T.laterM[1]);
    }
  });

  it('lets a player who keeps looking away go when the last window closes', () => {
    const { s, v } = start();
    const events: string[] = [];
    for (let t = 0.1; t < 20; t += 0.1) {
      const e = stepNishi(s, v, false, T, rand, t);
      if (e !== 'none') events.push(e);
    }
    expect(events).toEqual(['called', 'survived']);
    expect(s.ended).toBe('survived');
  });

  it('takes a player who turns toward the call within its window', () => {
    const { s } = start();
    const c = s.calls[0] as NishiCall;
    const turned: NishiViewer = { x: 0, z: 0, yawRad: Math.atan2(-c.x, -c.z) };
    expect(stepNishi(s, turned, false, T, rand, 1)).toBe('taken');
    expect(s.phase).toBe('taken');
    expect(s.takenBy).toBe(0);
  });

  it('doesn’t take a player who turns after every window has closed', () => {
    const { s, v } = start();
    for (let t = 0.1; t < 20; t += 0.1) stepNishi(s, v, false, T, rand, t);
    const c = s.calls[1] as NishiCall;
    const turned: NishiViewer = { x: 0, z: 0, yawRad: Math.atan2(-c.x, -c.z) };
    expect(stepNishi(s, turned, false, T, rand, 21)).toBe('none');
    expect(s.ended).toBe('survived');
  });

  it('is broken by covering the ears during a window', () => {
    const { s, v } = start();
    expect(stepNishi(s, v, true, T, rand, 2)).toBe('broken');
    expect(s.phase).toBe('gone');
    expect(startNishi(s, v, 'bhola', T, rand, 3)).toBe(true);
  });

  it('makes a third call only in a story moment', () => {
    const { s, v } = start(true);
    const events: string[] = [];
    for (let t = 0.1; t < 30; t += 0.1) {
      const e = stepNishi(s, v, false, T, rand, t);
      if (e !== 'none') events.push(e);
    }
    expect(events).toEqual(['called', 'called', 'survived']);
    expect(s.calls.length).toBe(3);
  });

  it('won’t start over a sequence under way', () => {
    const { s, v } = start();
    expect(startNishi(s, v, 'jaiswal', T, rand, 1)).toBe(false);
  });
});
