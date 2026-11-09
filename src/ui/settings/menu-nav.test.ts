import type { GamepadLike } from '@engine/input';
import { describe, expect, it } from 'vitest';
import type { NavAction } from './menu-nav';
import { createHeld, createPadNavState, NAV_REPEAT, readPadNav, stepPadNav } from './menu-nav';

const pad = (pressed: readonly number[], axes: readonly number[] = [0, 0]): GamepadLike => ({
  connected: true,
  mapping: 'standard',
  axes,
  buttons: Array.from({ length: 17 }, (_, i) => ({
    pressed: pressed.includes(i),
    value: pressed.includes(i) ? 1 : 0,
  })),
});

/** Runs polls at the given times with the pad state each one sees; returns what fired when. */
function run(polls: readonly [number, GamepadLike | null][]): [number, NavAction][] {
  const state = createPadNavState();
  const held = createHeld();
  const out: [number, NavAction][] = [];
  for (const [t, p] of polls) stepPadNav(state, readPadNav(p, held), t, (a) => out.push([t, a]));
  return out;
}

describe('readPadNav', () => {
  it('maps the d-pad, A, B and the shoulders, and the stick past its threshold', () => {
    const held = readPadNav(pad([0, 1, 4, 5, 12]), createHeld());
    expect(held).toMatchObject({
      up: true,
      down: false,
      confirm: true,
      back: true,
      prevSection: true,
      nextSection: true,
    });
    expect(readPadNav(pad([], [0.9, 0]), createHeld()).right).toBe(true);
    expect(readPadNav(pad([], [0.3, 0]), createHeld()).right).toBe(false);
    expect(readPadNav(null, createHeld()).confirm).toBe(false);
  });

  it('counts an analog trigger-like button by its travel', () => {
    const p = pad([]);
    const buttons = p.buttons.map((b, i) => (i === 0 ? { pressed: false, value: 0.8 } : b));
    expect(readPadNav({ ...p, buttons }, createHeld()).confirm).toBe(true);
  });
});

describe('stepPadNav', () => {
  it('fires a button once a press, on the press', () => {
    const a = pad([0]);
    expect(
      run([
        [0, pad([])],
        [16, a],
        [32, a],
        [500, a],
        [516, pad([])],
        [532, a],
      ]),
    ).toEqual([
      [16, 'confirm'],
      [532, 'confirm'],
    ]);
  });

  it('ignores buttons already held when the menu opened, until they are released', () => {
    const a = pad([0]);
    expect(
      run([
        [0, a],
        [16, a],
        [32, pad([])],
        [48, a],
      ]),
    ).toEqual([[48, 'confirm']]);
  });

  it('repeats a held direction after a delay, then steadily', () => {
    const down = pad([13]);
    const polls: [number, GamepadLike][] = [[0, pad([])]];
    for (let t = 16; t <= 1000; t += 16) polls.push([t, down]);
    const fired = run(polls).map(([t]) => t);
    expect(fired[0]).toBe(16);
    expect(fired[1]).toBeGreaterThanOrEqual(16 + NAV_REPEAT.delayMs);
    expect(fired[1]).toBeLessThan(16 + NAV_REPEAT.delayMs + 16);
    const gaps = fired.slice(2).map((t, i) => t - (fired[i + 1] ?? 0));
    for (const gap of gaps) {
      expect(gap).toBeGreaterThanOrEqual(NAV_REPEAT.everyMs);
      expect(gap).toBeLessThan(NAV_REPEAT.everyMs + 16);
    }
  });

  it('never repeats a button', () => {
    const b = pad([1]);
    const polls: [number, GamepadLike][] = [[0, pad([])]];
    for (let t = 16; t <= 1500; t += 16) polls.push([t, b]);
    expect(run(polls)).toEqual([[16, 'back']]);
  });
});
