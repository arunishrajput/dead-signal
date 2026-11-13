import { describe, expect, it } from 'vitest';
import { createConeScratch, createUseState, pickInCone, stepUse } from './focus';
import type { Interactable, Point } from './registry';
import { createInteractableRegistry } from './registry';

const item = (id: string, point: Point, available = true): Interactable => ({
  id,
  kind: 'use',
  point,
  verb: () => 'use',
  holdS: () => 0,
  available: () => available,
  hint: null,
  interact: () => {},
});

const EYE = { x: 0, y: 1.6, z: 0 };
const AHEAD = { x: 0, y: 0, z: -1 };
const COS15 = Math.cos((15 * Math.PI) / 180);
const sees = () => true;

describe('pickInCone', () => {
  it('picks the point nearest the view centre within reach and the cone', () => {
    const scratch = createConeScratch();
    const straight = item('straight', { x: 0, y: 1.6, z: -2 });
    const aside = item('aside', { x: 0.3, y: 1.6, z: -1.5 }); // ~11° off
    expect(pickInCone(EYE, AHEAD, [aside, straight], 2.2, COS15, sees, scratch)).toBe(straight);
  });

  it('ignores points beyond reach, outside the cone or unavailable', () => {
    const scratch = createConeScratch();
    const far = item('far', { x: 0, y: 1.6, z: -2.3 });
    const wide = item('wide', { x: 0.7, y: 1.6, z: -1.5 }); // ~25° off
    const behind = item('behind', { x: 0, y: 1.6, z: 1 });
    const off = item('off', { x: 0, y: 1.6, z: -1 }, false);
    expect(pickInCone(EYE, AHEAD, [far, wide, behind, off], 2.2, COS15, sees, scratch)).toBeNull();
  });

  it('falls back to the next best when the best is out of sight', () => {
    const scratch = createConeScratch();
    const hidden = item('hidden', { x: 0, y: 1.6, z: -1 });
    const seen = item('seen', { x: 0.2, y: 1.6, z: -1.2 });
    const tested: string[] = [];
    const picked = pickInCone(
      EYE,
      AHEAD,
      [hidden, seen],
      2.2,
      COS15,
      (i) => {
        tested.push(i.id);
        return i !== hidden;
      },
      scratch,
    );
    expect(picked).toBe(seen);
    expect(tested).toEqual(['hidden', 'seen']);
  });

  it('measures the cone in 3D (a point high above the gaze is out)', () => {
    const scratch = createConeScratch();
    const high = item('high', { x: 0, y: 2.4, z: -1 }); // ~39° up
    expect(pickInCone(EYE, AHEAD, [high], 2.2, COS15, sees, scratch)).toBeNull();
  });
});

describe('stepUse', () => {
  it('fires a press-kind focus on the press', () => {
    const s = createUseState();
    expect(stepUse(s, 'a', 0, true, true, 1 / 60)).toBe('fire');
    expect(stepUse(s, 'a', 0, false, true, 1 / 60)).toBe('idle');
  });

  it('does nothing without a focus', () => {
    const s = createUseState();
    expect(stepUse(s, null, 0, true, true, 1 / 60)).toBe('idle');
  });

  it('fires a hold after its time, once, until released', () => {
    const s = createUseState();
    expect(stepUse(s, 'a', 0.5, true, true, 0.1)).toBe('start');
    for (let i = 0; i < 4; i++) expect(stepUse(s, 'a', 0.5, false, true, 0.1)).toBe('hold');
    expect(stepUse(s, 'a', 0.5, false, true, 0.1)).toBe('fire');
    // Still held: nothing restarts.
    expect(stepUse(s, 'a', 0.5, false, true, 0.1)).toBe('idle');
    expect(stepUse(s, 'a', 0.5, true, true, 0.1)).toBe('idle');
    // Released, then pressed again: a new hold.
    expect(stepUse(s, 'a', 0.5, false, false, 0.1)).toBe('idle');
    expect(stepUse(s, 'a', 0.5, true, true, 0.1)).toBe('start');
  });

  it('cancels a hold when let go or when the focus moves', () => {
    const s = createUseState();
    stepUse(s, 'a', 1, true, true, 0.1);
    expect(stepUse(s, 'a', 1, false, false, 0.1)).toBe('cancel');
    stepUse(s, 'a', 1, true, true, 0.1);
    expect(stepUse(s, 'b', 1, false, true, 0.1)).toBe('cancel');
    expect(s.holding).toBeNull();
  });
});

describe('interactable registry', () => {
  it('finds by id, by collider and by place, and forgets on removal', () => {
    const r = createInteractableRegistry(8);
    const a = item('a', { x: 1, y: 0, z: 1 });
    const b = item('b', { x: 30, y: 0, z: 30 });
    const removeA = r.add(a);
    r.add(b);
    r.bindCollider(7, 'a');
    expect(r.get('a')).toBe(a);
    expect(r.byCollider(7)).toBe(a);
    expect(r.near({ x: 0, y: 0, z: 0 }, [])).toEqual([a]);
    removeA();
    expect(r.get('a')).toBeUndefined();
    expect(r.byCollider(7)).toBeUndefined();
    expect(r.near({ x: 0, y: 0, z: 0 }, [])).toEqual([]);
    expect(r.size).toBe(1);
  });

  it('reads the cells around the query across cell borders', () => {
    const r = createInteractableRegistry(8);
    const a = item('a', { x: 7.9, y: 0, z: -0.1 });
    r.add(a);
    expect(r.near({ x: 8.1, y: 0, z: 0.1 }, [])).toEqual([a]);
  });

  it('re-files a moved point', () => {
    const r = createInteractableRegistry(8);
    const a = item('a', { x: 0, y: 0, z: 0 });
    r.add(a);
    a.point.x = 40;
    r.moved('a');
    expect(r.near({ x: 0, y: 0, z: 0 }, [])).toEqual([]);
    expect(r.near({ x: 40, y: 0, z: 0 }, [])).toEqual([a]);
  });

  it('refuses a duplicate id', () => {
    const r = createInteractableRegistry(8);
    r.add(item('a', { x: 0, y: 0, z: 0 }));
    expect(() => r.add(item('a', { x: 0, y: 0, z: 0 }))).toThrow(/already registered/);
  });

  it('keeps a press made with nothing in focus while held, for the buffer only', () => {
    const s = createUseState();
    // Pressed on a frame focus flickered away; focus is back next frame, still held: it starts.
    expect(stepUse(s, null, 0.5, true, true, 1 / 60, 0.15)).toBe('idle');
    expect(stepUse(s, 'a', 0.5, false, true, 1 / 60, 0.15)).toBe('start');
    // Past the buffer, a held key starts nothing.
    const t = createUseState();
    expect(stepUse(t, null, 0.5, true, true, 0.1, 0.15)).toBe('idle');
    expect(stepUse(t, null, 0.5, false, true, 0.1, 0.15)).toBe('idle');
    expect(stepUse(t, 'a', 0.5, false, true, 0.1, 0.15)).toBe('idle');
    // Released in between: nothing kept.
    const u = createUseState();
    expect(stepUse(u, null, 0, true, true, 1 / 60, 0.15)).toBe('idle');
    expect(stepUse(u, null, 0, false, false, 1 / 60, 0.15)).toBe('idle');
    expect(stepUse(u, 'a', 0, false, true, 1 / 60, 0.15)).toBe('idle');
    // A fired hold doesn't re-fire from the buffer while the key stays down.
    const v = createUseState();
    expect(stepUse(v, 'a', 0, true, true, 1 / 60, 0.15)).toBe('fire');
    expect(stepUse(v, 'b', 0, false, true, 1 / 60, 0.15)).toBe('idle');
  });
});
