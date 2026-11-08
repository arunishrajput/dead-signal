import { describe, expect, it } from 'vitest';
import { createWards, saltLine, segmentsCross } from './wards';

describe('wards (GDD §7.6)', () => {
  it("a diya's circle holds back Pishach and Listeners, not the Chudail", () => {
    const w = createWards();
    w.add({
      id: 'd1',
      source: 'diya',
      shape: { kind: 'circle', x: 0, z: 0, radiusM: 6 },
      against: ['pishach', 'listener'],
      endsAtS: 60,
    });
    expect(w.inside(3, 4, 'pishach')).toBe(true);
    expect(w.inside(5, 4, 'pishach')).toBe(false);
    expect(w.inside(1, 1, 'chudail')).toBe(false);
  });

  it('a salt line stops a step across it, not one alongside', () => {
    const w = createWards();
    const line = saltLine(0, 0, 0, 3);
    w.add({
      id: 's1',
      source: 'salt',
      shape: { kind: 'line', ...line },
      against: ['pishach'],
      endsAtS: 90,
    });
    // Yaw 0 faces −z: the line runs along x.
    expect(line.ax).toBeCloseTo(-1.5, 9);
    expect(line.bx).toBeCloseTo(1.5, 9);
    expect(w.crosses(0, 1, 0, -1, 'pishach')).toBe(true);
    expect(w.crosses(0, 1, 0, 0.5, 'pishach')).toBe(false);
    expect(w.crosses(2, 1, 2, -1, 'pishach')).toBe(false);
    expect(w.crosses(0, 1, 0, -1, 'chudail')).toBe(false);
  });

  it('expires by sim time and ends early on demand', () => {
    const w = createWards();
    const circle = { kind: 'circle', x: 0, z: 0, radiusM: 1 } as const;
    w.add({ id: 'a', source: 'diya', shape: circle, against: ['pishach'], endsAtS: 10 });
    w.add({ id: 'b', source: 'diya', shape: circle, against: ['pishach'], endsAtS: 20 });
    expect(w.expire(9.9)).toEqual([]);
    expect(w.expire(10).map((x) => x.id)).toEqual(['a']);
    expect(w.end('b')?.id).toBe('b');
    expect(w.end('b')).toBeNull();
    expect(w.list()).toEqual([]);
  });

  it('crossing test: touching counts, parallel apart does not', () => {
    expect(segmentsCross(0, 0, 2, 0, 1, -1, 1, 0)).toBe(true);
    expect(segmentsCross(0, 0, 2, 0, 0, 1, 2, 1)).toBe(false);
  });
});
