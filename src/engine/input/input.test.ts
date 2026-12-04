import { describe, expect, it } from 'vitest';
import type { Bindings } from './bindings';
import type { PadButton } from './codes';
import { PAD_BUTTONS } from './codes';
import type { GamepadLike } from './gamepad';
import type { InputEventTarget, InputOptions, InputTuning, LookSettings } from './input';
import { createInput } from './input';

const ACTIONS = ['jump', 'sprint', 'use', 'aim', 'next', 'prev'] as const;
type Action = (typeof ACTIONS)[number];

const BINDINGS: Bindings<Action> = {
  jump: ['key:Space', 'pad:a'],
  sprint: ['key:ShiftLeft', 'key:ShiftRight'],
  use: ['mouse:0'],
  aim: ['mouse:2', 'pad:lt'],
  next: ['wheel:up'],
  prev: ['wheel:down'],
};

const TUNING: InputTuning = {
  mouseRadPerPx: 0.01,
  padLookRadPerS: 2,
  padLookExponent: 2,
  stickDeadzone: 0.2,
  triggerThreshold: 0.4,
  wheelNotchPx: 100,
};

const LOOK: LookSettings = { sensitivity: 1, invertY: false, smoothing: false };

const DT = 1 / 60;

function pad(
  buttons: Partial<Record<PadButton, number>> = {},
  axes: number[] = [0, 0, 0, 0],
  mapping = 'standard',
): GamepadLike {
  return {
    connected: true,
    mapping,
    axes,
    buttons: PAD_BUTTONS.map((b) => ({ pressed: (buttons[b] ?? 0) > 0.5, value: buttons[b] ?? 0 })),
  };
}

function setup(options: Partial<InputOptions<Action>> = {}) {
  let locked = true;
  let pads: (GamepadLike | null)[] = [];
  const target = new EventTarget();
  const input = createInput<Action>({
    actions: ACTIONS,
    bindings: BINDINGS,
    tuning: TUNING,
    look: LOOK,
    isPointerLocked: () => locked,
    getGamepads: () => pads,
    ...options,
  });
  // A Node EventTarget stands in for the window; only the listener plumbing is used.
  const detach = input.attach(target as unknown as InputEventTarget);
  const fire = (type: string, props: Record<string, unknown> = {}): Event => {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    target.dispatchEvent(event);
    return event;
  };
  const key = (type: 'keydown' | 'keyup', code: string, repeat = false): Event =>
    fire(type, { code, repeat });
  return {
    input,
    fire,
    key,
    detach,
    setLocked: (value: boolean) => {
      locked = value;
    },
    setPads: (value: (GamepadLike | null)[]) => {
      pads = value;
      fire('gamepadconnected');
    },
  };
}

const states = (input: ReturnType<typeof setup>['input'], action: Action) => ({
  pressed: input.pressed(action),
  held: input.held(action),
  released: input.released(action),
});

describe('input action states', () => {
  it('reports pressed and held on the poll after a keydown, then held alone', () => {
    const { input, key } = setup();
    key('keydown', 'Space');
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: true, held: true, released: false });
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: false, held: true, released: false });
  });

  it('reports released on the poll after a keyup, once', () => {
    const { input, key } = setup();
    key('keydown', 'Space');
    input.poll(DT);
    key('keyup', 'Space');
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: false, held: false, released: true });
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: false, held: false, released: false });
  });

  it('stretches a tap between two polls into one frame of held', () => {
    const { input, key } = setup();
    key('keydown', 'Space');
    key('keyup', 'Space');
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: true, held: true, released: false });
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: false, held: false, released: true });
  });

  it('ignores key auto-repeat', () => {
    const { input, key } = setup();
    key('keydown', 'Space');
    input.poll(DT);
    key('keydown', 'Space', true);
    input.poll(DT);
    expect(states(input, 'jump')).toEqual({ pressed: false, held: true, released: false });
  });

  it('holds an action while any of its bindings is down', () => {
    const { input, key } = setup();
    key('keydown', 'ShiftLeft');
    input.poll(DT);
    key('keydown', 'ShiftRight');
    key('keyup', 'ShiftLeft');
    input.poll(DT);
    expect(states(input, 'sprint')).toEqual({ pressed: false, held: true, released: false });
    key('keyup', 'ShiftRight');
    input.poll(DT);
    expect(input.released('sprint')).toBe(true);
  });

  it('applies rebinding immediately', () => {
    const { input, key } = setup();
    input.setBindings({ ...BINDINGS, jump: ['key:KeyJ'] });
    key('keydown', 'Space');
    input.poll(DT);
    expect(input.held('jump')).toBe(false);
    key('keydown', 'KeyJ');
    input.poll(DT);
    expect(input.pressed('jump')).toBe(true);
  });

  it('releases everything when the window loses focus', () => {
    const { input, key, fire } = setup();
    key('keydown', 'Space');
    fire('mousedown', { button: 0 });
    input.poll(DT);
    fire('blur');
    input.poll(DT);
    expect(input.released('jump')).toBe(true);
    expect(input.released('use')).toBe(true);
    expect(input.heldActions()).toEqual([]);
  });

  it('stops listening after detach', () => {
    const { input, key, detach } = setup();
    detach();
    key('keydown', 'Space');
    input.poll(DT);
    expect(input.held('jump')).toBe(false);
  });

  it('prevents the default browser action only for bound keys under pointer lock', () => {
    const { key, setLocked } = setup();
    expect(key('keydown', 'Space').defaultPrevented).toBe(true);
    expect(key('keydown', 'F5').defaultPrevented).toBe(false);
    setLocked(false);
    expect(key('keydown', 'ShiftLeft').defaultPrevented).toBe(false);
  });
});

describe('input mouse', () => {
  it('ignores buttons and movement while the pointer is unlocked', () => {
    const { input, fire, setLocked } = setup();
    setLocked(false);
    fire('mousedown', { button: 0 });
    fire('mousemove', { movementX: 50, movementY: 20 });
    input.poll(DT);
    expect(input.held('use')).toBe(false);
    expect(input.look).toEqual({ x: 0, y: 0 });
  });

  it('maps buttons by index and releases them even after the lock is lost', () => {
    const { input, fire, setLocked } = setup();
    fire('mousedown', { button: 2 });
    input.poll(DT);
    expect(input.pressed('aim')).toBe(true);
    setLocked(false);
    fire('mouseup', { button: 2 });
    input.poll(DT);
    expect(input.released('aim')).toBe(true);
  });

  it('turns movement into look radians with sensitivity and invert', () => {
    const { input, fire } = setup();
    input.setLook({ ...LOOK, sensitivity: 2 });
    fire('mousemove', { movementX: 6, movementY: 2 });
    fire('mousemove', { movementX: 4, movementY: 3 });
    input.poll(DT);
    // 10 px right and 5 px down, at 0.01 rad/px × 2.
    expect(input.look.x).toBeCloseTo(0.2);
    expect(input.look.y).toBeCloseTo(-0.1);
    input.setLook({ ...LOOK, sensitivity: 2, invertY: true });
    fire('mousemove', { movementX: 0, movementY: 5 });
    input.poll(DT);
    expect(input.look.y).toBeCloseTo(0.1);
    input.poll(DT);
    expect(input.look).toEqual({ x: 0, y: 0 });
  });

  it('smooths over two frames without losing movement', () => {
    const { input, fire } = setup({ look: { ...LOOK, smoothing: true } });
    fire('mousemove', { movementX: 10, movementY: 0 });
    input.poll(DT);
    const first = input.look.x;
    input.poll(DT);
    expect(first).toBeCloseTo(0.05);
    expect(first + input.look.x).toBeCloseTo(0.1);
  });

  it('turns wheel travel into notches, one tap each', () => {
    const { input, fire } = setup();
    fire('wheel', { deltaY: 60, deltaMode: 0 });
    input.poll(DT);
    expect(input.held('prev')).toBe(false);
    fire('wheel', { deltaY: 60, deltaMode: 0 });
    input.poll(DT);
    expect(input.pressed('prev')).toBe(true);
    input.poll(DT);
    expect(input.released('prev')).toBe(true);
    // A direction change discards the leftover travel; Firefox reports lines.
    fire('wheel', { deltaY: -3, deltaMode: 1 });
    input.poll(DT);
    expect(input.pressed('next')).toBe(false);
    fire('wheel', { deltaY: -1, deltaMode: 1 });
    input.poll(DT);
    expect(input.pressed('next')).toBe(true);
  });
});

describe('input gamepad', () => {
  it('reads nothing until a pad connects', () => {
    let calls = 0;
    const { input } = setup({
      getGamepads: () => {
        calls += 1;
        return [];
      },
    });
    // Once, at attach (pads already there), then not per poll.
    expect(calls).toBe(1);
    input.poll(DT);
    expect(calls).toBe(1);
  });

  it('reads a pad connected before it attached, with no event (P18.6: the title, a retry)', () => {
    const { input } = setup({ getGamepads: () => [pad({ a: 1 })] });
    input.poll(DT);
    expect(input.pressed('jump')).toBe(true);
  });

  it('still reads the pad after a detach and a new attach', () => {
    const pads = [pad({ a: 1 })];
    const { input, detach } = setup({ getGamepads: () => pads });
    detach();
    input.attach(new EventTarget() as unknown as InputEventTarget);
    input.poll(DT);
    expect(input.pressed('jump')).toBe(true);
  });

  it('maps standard buttons, with triggers pressed past the threshold', () => {
    const { input, setPads } = setup();
    setPads([null, pad({ a: 1, lt: 0.3 })]);
    input.poll(DT);
    expect(input.pressed('jump')).toBe(true);
    expect(input.held('aim')).toBe(false);
    setPads([null, pad({ a: 1, lt: 0.7 })]);
    input.poll(DT);
    expect(input.held('aim')).toBe(true);
    expect(input.value('aim')).toBeCloseTo(0.7);
  });

  it('applies the stick deadzone, flips y to forward-positive, and scales look by dt', () => {
    const { input, setPads } = setup();
    setPads([pad({}, [0.1, 0.1, 1, 0])]);
    input.poll(0.5);
    expect(input.leftStick).toEqual({ x: 0, y: 0 });
    // Full right deflection at 2 rad/s for 0.5 s.
    expect(input.look.x).toBeCloseTo(1);
    expect(input.look.y).toBeCloseTo(0);
    // Stick pushed away from the player: axis 1 reads -1, forward is +y.
    setPads([pad({}, [0, -1, 0, 0])]);
    input.poll(DT);
    expect(input.leftStick.y).toBeCloseTo(1);
  });
});

describe('input injection', () => {
  it('drives actions and look like devices do', () => {
    const { input } = setup();
    input.inject.press('jump');
    input.inject.hold('sprint');
    input.inject.look(0.3, -0.2);
    input.poll(DT);
    expect(input.pressed('jump')).toBe(true);
    expect(input.held('sprint')).toBe(true);
    expect(input.look).toEqual({ x: 0.3, y: -0.2 });
    input.poll(DT);
    expect(input.released('jump')).toBe(true);
    expect(input.held('sprint')).toBe(true);
    expect(input.look).toEqual({ x: 0, y: 0 });
    input.inject.release('sprint');
    input.poll(DT);
    expect(input.released('sprint')).toBe(true);
  });
});
