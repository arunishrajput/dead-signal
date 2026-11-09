import type { GamepadLike } from '@engine/input/gamepad';
import { describe, expect, it } from 'vitest';
import type { MenuNav, MenuPadTuning } from './menu-pad';
import { createPadRepeat, heldMask, MENU_NAVS, pickPad } from './menu-pad';

const TUNING: MenuPadTuning = {
  deadzone: 0.15,
  stickThreshold: 0.5,
  repeatDelayMs: 400,
  repeatIntervalMs: 100,
};

function pad(
  pressed: readonly number[] = [],
  axes: readonly number[] = [0, 0, 0, 0],
  mapping = 'standard',
): GamepadLike {
  return {
    connected: true,
    mapping,
    axes,
    buttons: Array.from({ length: 17 }, (_, i) => ({
      pressed: pressed.includes(i),
      value: pressed.includes(i) ? 1 : 0,
    })),
  };
}

const navs = (mask: number): MenuNav[] => MENU_NAVS.filter((_, i) => mask & (1 << i));

describe('pickPad', () => {
  it('prefers a connected standard pad, else any connected one', () => {
    const odd = pad([], [0, 0], '');
    const std = pad();
    expect(pickPad([null, odd, std])).toBe(std);
    expect(pickPad([odd, null])).toBe(odd);
    expect(pickPad([{ ...std, connected: false }])).toBeNull();
    expect(pickPad(null)).toBeNull();
  });
});

describe('heldMask', () => {
  it('reads A, B and the d-pad', () => {
    expect(navs(heldMask(pad([0]), TUNING))).toEqual(['confirm']);
    expect(navs(heldMask(pad([1, 12]), TUNING))).toEqual(['up', 'back']);
    expect(navs(heldMask(pad([13, 14, 15]), TUNING))).toEqual(['down', 'left', 'right']);
    expect(heldMask(null, TUNING)).toBe(0);
  });

  it('reads the stick along its stronger axis once past the threshold', () => {
    expect(navs(heldMask(pad([], [0.9, 0.2]), TUNING))).toEqual(['right']);
    expect(navs(heldMask(pad([], [-0.3, -0.8]), TUNING))).toEqual(['up']);
    expect(navs(heldMask(pad([], [0.1, 0.95]), TUNING))).toEqual(['down']);
  });

  it('ignores a stick inside the deadzone or short of the threshold', () => {
    expect(heldMask(pad([], [0.12, 0.05]), TUNING)).toBe(0);
    // 0.5 past a 0.15 deadzone rescales to ~0.41: not yet a direction.
    expect(heldMask(pad([], [0.5, 0]), TUNING)).toBe(0);
  });
});

describe('createPadRepeat', () => {
  const run = (frames: readonly (readonly [mask: number, t: number])[]): MenuNav[] => {
    const out: MenuNav[] = [];
    const repeat = createPadRepeat(TUNING);
    for (const [mask, t] of frames) repeat.update(mask, t, (n) => out.push(n));
    return out;
  };
  const RIGHT = 8;
  const CONFIRM = 16;

  it('emits once on a press', () => {
    expect(
      run([
        [0, 0],
        [RIGHT, 16],
        [RIGHT, 32],
        [0, 48],
      ]),
    ).toEqual(['right']);
  });

  it('repeats a held direction after the delay, then at the interval', () => {
    const frames: [number, number][] = [[0, 0]];
    for (let t = 16; t <= 700; t += 16) frames.push([RIGHT, t]);
    // Pressed at 16: repeats due at 416, then every 100 ms from each repeat (frame-quantised).
    expect(run(frames)).toEqual(['right', 'right', 'right', 'right']);
  });

  it('never repeats A or B', () => {
    const frames: [number, number][] = [[0, 0]];
    for (let t = 16; t <= 1500; t += 16) frames.push([CONFIRM, t]);
    expect(run(frames)).toEqual(['confirm']);
  });

  it('ignores what is held when it starts until it is released', () => {
    expect(
      run([
        [CONFIRM, 0],
        [CONFIRM, 16],
        [CONFIRM, 900],
      ]),
    ).toEqual([]);
    expect(
      run([
        [CONFIRM, 0],
        [0, 16],
        [CONFIRM, 32],
      ]),
    ).toEqual(['confirm']);
    // A direction held from the start doesn't repeat either, but a new button acts.
    expect(
      run([
        [RIGHT, 0],
        [RIGHT | CONFIRM, 500],
        [RIGHT | CONFIRM, 1000],
      ]),
    ).toEqual(['confirm']);
  });

  it('primes again after a reset', () => {
    const out: MenuNav[] = [];
    const repeat = createPadRepeat(TUNING);
    repeat.update(0, 0, (n) => out.push(n));
    repeat.update(CONFIRM, 16, (n) => out.push(n));
    repeat.reset();
    repeat.update(CONFIRM, 32, (n) => out.push(n));
    repeat.update(CONFIRM, 48, (n) => out.push(n));
    expect(out).toEqual(['confirm']);
  });
});
