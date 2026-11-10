import { describe, expect, it } from 'vitest';
import type { AiLod, AiLodTuning, LodCandidate } from './lod';
import { lodFor, updateLods } from './lod';

const T: AiLodTuning = { nearM: 60, farM: 250, hysteresisM: 8, maxNear: 4, engagedMaxM: 120 };

const candidate = (distanceM: number, current: AiLod = 'far', engaged = false): LodCandidate => ({
  distanceM,
  engaged,
  current,
  next: current,
});

/** Runs `updateLods` and applies `next` → `current`, as the creature manager will. */
const step = (t: AiLodTuning, list: LodCandidate[]): void => {
  updateLods(t, list);
  for (const c of list) c.current = c.next;
};

describe('lodFor', () => {
  it('switches near ↔ far with hysteresis both ways', () => {
    expect(lodFor(T, 55, 'far', false)).toBe('far');
    expect(lodFor(T, 52, 'far', false)).toBe('far');
    expect(lodFor(T, 51.9, 'far', false)).toBe('near');
    expect(lodFor(T, 65, 'near', false)).toBe('near');
    expect(lodFor(T, 68, 'near', false)).toBe('near');
    expect(lodFor(T, 68.1, 'near', false)).toBe('far');
  });

  it('goes dormant beyond farM + hysteresis and wakes below farM − hysteresis', () => {
    expect(lodFor(T, 258, 'far', false)).toBe('far');
    expect(lodFor(T, 258.1, 'far', false)).toBe('dormant');
    expect(lodFor(T, 245, 'dormant', false)).toBe('dormant');
    expect(lodFor(T, 241.9, 'dormant', false)).toBe('far');
  });

  it('skips levels on a jump', () => {
    expect(lodFor(T, 300, 'near', false)).toBe('dormant');
    expect(lodFor(T, 30, 'dormant', false)).toBe('near');
  });

  it('keeps an engaged creature near up to engagedMaxM (with hysteresis), then plain rules', () => {
    expect(lodFor(T, 100, 'near', true)).toBe('near');
    expect(lodFor(T, 100, 'near', false)).toBe('far');
    expect(lodFor(T, 128, 'near', true)).toBe('near');
    expect(lodFor(T, 128.1, 'near', true)).toBe('far');
    expect(lodFor(T, 111.9, 'far', true)).toBe('near');
    expect(lodFor(T, 115, 'far', true)).toBe('far');
    expect(lodFor(T, 300, 'near', true)).toBe('dormant');
  });
});

describe('updateLods', () => {
  it("doesn't flicker on a boundary over many ticks", () => {
    // Distance wobbling ±6 m around each boundary (within the 8 m hysteresis), from either side.
    for (const [boundary, inner, outer] of [
      [T.nearM, 'near', 'far'],
      [T.farM, 'far', 'dormant'],
    ] as const) {
      for (const start of [inner, outer]) {
        const c = candidate(boundary, start);
        let changes = 0;
        for (let i = 0; i < 2000; i++) {
          const wobble = Math.sin(i * 0.37) * 4 + Math.sin(i * 1.91) * 2;
          const next = { ...c, distanceM: boundary + wobble };
          const list = [next];
          step(T, list);
          if (next.current !== c.current) changes++;
          c.current = next.current;
        }
        expect(changes).toBe(0);
        expect(c.current).toBe(start);
      }
    }
  });

  it('switches once each way for a creature walking out and back', () => {
    const switches: { atM: number; to: AiLod }[] = [];
    const c = candidate(10, 'near');
    const walk = (fromM: number, toM: number) => {
      const stepM = fromM < toM ? 0.5 : -0.5;
      for (let d = fromM; d !== toM; d += stepM) {
        const list = [{ ...c, distanceM: d }];
        step(T, list);
        const now = (list[0] as LodCandidate).current;
        if (now !== c.current) switches.push({ atM: d, to: now });
        c.current = now;
      }
    };
    walk(10, 300);
    walk(300, 10);
    expect(switches).toEqual([
      { atM: 68.5, to: 'far' },
      { atM: 258.5, to: 'dormant' },
      { atM: 241.5, to: 'far' },
      { atM: 51.5, to: 'near' },
    ]);
  });

  it('keeps at most maxNear near: the closest win, the rest far', () => {
    const list = [30, 10, 50, 20, 40].map((d) => candidate(d, 'far'));
    updateLods({ ...T, maxNear: 2 }, list);
    expect(list.map((c) => c.next)).toEqual(['far', 'near', 'far', 'near', 'far']);
    expect(list.map((c) => c.distanceM)).toEqual([30, 10, 50, 20, 40]); // input order untouched
    updateLods({ ...T, maxNear: 0 }, list);
    expect(list.every((c) => c.next === 'far')).toBe(true);
  });

  it('breaks ties by input order', () => {
    const list = [20, 20, 20, 20].map((d) => candidate(d, 'far'));
    updateLods({ ...T, maxNear: 2 }, list);
    expect(list.map((c) => c.next)).toEqual(['near', 'near', 'far', 'far']);
  });

  it('lets a creature already near keep its place against one barely closer', () => {
    const tuning = { ...T, maxNear: 1 };
    const incumbent = candidate(35, 'near');
    const challenger = candidate(30, 'far');
    updateLods(tuning, [challenger, incumbent]);
    expect([challenger.next, incumbent.next]).toEqual(['far', 'near']);
    const closer = candidate(26, 'far');
    updateLods(tuning, [closer, incumbent]);
    expect([closer.next, incumbent.next]).toEqual(['near', 'far']);
  });

  it('gives engaged creatures the budget first', () => {
    const wandering = candidate(10, 'near');
    const chasing = candidate(110, 'near', true);
    updateLods({ ...T, maxNear: 1 }, [wandering, chasing]);
    expect([wandering.next, chasing.next]).toEqual(['far', 'near']);
  });

  it('leaves far and dormant creatures alone when under budget', () => {
    const list = [candidate(10), candidate(100), candidate(400, 'far'), candidate(200, 'dormant')];
    updateLods(T, list);
    expect(list.map((c) => c.next)).toEqual(['near', 'far', 'dormant', 'far']);
  });

  it('handles many calls and growing candidate counts without changing answers', () => {
    const list: LodCandidate[] = [];
    for (let i = 0; i < 100; i++) list.push(candidate((i * 37) % 300, 'far'));
    for (let n = 0; n < 10_000; n++) updateLods(T, list);
    const near = list.filter((c) => c.next === 'near').map((c) => c.distanceM);
    // The four closest (0, 1, 5 and 9 m), in input order.
    expect(near).toEqual([0, 9, 5, 1]);
    // 18 want near (< 52 m): 14 of them over budget stay far; 14 are beyond 258 m: dormant.
    expect(list.filter((c) => c.next === 'dormant')).toHaveLength(14);
    expect(list.filter((c) => c.next === 'far')).toHaveLength(82);
  });
});
