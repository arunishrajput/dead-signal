import type { System } from '@engine/core/scheduler';
import type { Bindings } from './bindings';
import type { InputCode } from './codes';
import { MOUSE_CODES, PAD_BUTTONS } from './codes';
import type { GamepadLike, Vec2Out } from './gamepad';
import { pickGamepad, radialDeadzone, responseCurve } from './gamepad';

/** Device constants (the game passes `content/tuning/input.ts`). */
export type InputTuning = {
  /** Look per pixel of mouse movement at sensitivity 1, in radians. */
  readonly mouseRadPerPx: number;
  /** Look rate at full right-stick deflection and sensitivity 1, in radians per second. */
  readonly padLookRadPerS: number;
  /** Right-stick response curve exponent (1 = linear). */
  readonly padLookExponent: number;
  /** Radial stick deadzone, 0 to 1. */
  readonly stickDeadzone: number;
  /** Trigger travel (0 to 1) at which `pad:lt` / `pad:rt` count as pressed. */
  readonly triggerThreshold: number;
  /** Wheel travel per notch in pixels (Chromium reports 100 per notch). */
  readonly wheelNotchPx: number;
};

/** The kind of device the player last used (prompt glyphs follow it). */
export type InputDevice = 'keyboard' | 'gamepad';

/** The player's look settings (from the settings store). */
export type LookSettings = {
  readonly sensitivity: number;
  readonly invertY: boolean;
  /** Averages the mouse over two frames (an accessibility option, GDD §11). */
  readonly smoothing: boolean;
};

/** The window events the input layer listens to (a plain EventTarget in tests). */
export type InputEventTarget = Pick<Window, 'addEventListener' | 'removeEventListener'>;

export type InputOptions<A extends string> = {
  readonly actions: readonly A[];
  readonly bindings: Bindings<A>;
  readonly tuning: InputTuning;
  readonly look: LookSettings;
  /** Mouse input counts only while this is true (default: `document.pointerLockElement` is set). */
  readonly isPointerLocked?: () => boolean;
  /** Default: `navigator.getGamepads()`. */
  readonly getGamepads?: () => readonly (GamepadLike | null)[];
};

/** Feeds the action layer directly, below the devices (`__DS__.input`, E2E). */
export type InputInjector<A extends string> = {
  /** A one-frame tap: pressed and held on the next poll, released on the one after. */
  press(action: A): void;
  /** Held from the next poll until {@link release}. */
  hold(action: A): void;
  release(action: A): void;
  releaseAll(): void;
  /** Adds look for the next poll, in radians (after sensitivity; +x right, +y up). */
  look(xRad: number, yRad: number): void;
};

export type Input<A extends string> = {
  /** Samples the devices and computes this frame's action states. Once per frame (input phase). */
  poll(dtS: number): void;
  /** Became active this frame. */
  pressed(action: A): boolean;
  /** Active this frame. */
  held(action: A): boolean;
  /** Became inactive this frame. */
  released(action: A): boolean;
  /** Analog strength in [0, 1] (1 for keys and buttons, trigger travel for `pad:lt` / `pad:rt`). */
  value(action: A): number;
  /** This frame's look change in radians: mouse plus right stick, sensitivity and invert applied. +x turns right, +y looks up. */
  readonly look: { readonly x: number; readonly y: number };
  /** Left stick after the deadzone, in the unit circle. +y is forward (stick pushed away). */
  readonly leftStick: { readonly x: number; readonly y: number };
  /** The device of the latest real (not injected) input: keys and mouse, or a gamepad. */
  readonly device: InputDevice;
  setBindings(bindings: Bindings<A>): void;
  setLook(look: LookSettings): void;
  readonly inject: InputInjector<A>;
  /** Starts listening to `target` (the window). Returns a function that stops and releases all. */
  attach(target: InputEventTarget): () => void;
  /** Releases every device input (focus loss); the next poll reports the releases. */
  reset(): void;
  /** Currently held actions (debug; allocates). */
  heldActions(): A[];
};

type RawButton = { down: boolean; tapped: boolean; value: number };

/** `deltaMode` 1 (lines, Firefox) and 2 (pages), converted to pixels. */
const WHEEL_LINE_PX = 33;
const WHEEL_PAGE_PX = 800;
const PAD_LT = PAD_BUTTONS.indexOf('lt');
const PAD_RT = PAD_BUTTONS.indexOf('rt');

/**
 * Keyboard, mouse (pointer lock, raw `movementX/Y` deltas) and a basic gamepad, mapped onto
 * named actions (ARCHITECTURE §13). Device events only update raw button state; `poll()` turns
 * it into per-frame `pressed` / `held` / `released`. A press and release between two polls
 * still counts as one frame of `held`, so quick taps and wheel notches are never lost.
 * Allocation-free per frame.
 */
export function createInput<A extends string>(options: InputOptions<A>): Input<A> {
  const { actions, tuning } = options;
  const count = actions.length;
  const indexOf = new Map<A, number>(actions.map((action, i) => [action, i]));
  const isPointerLocked = options.isPointerLocked ?? (() => document.pointerLockElement !== null);
  const getGamepads = options.getGamepads ?? (() => navigator.getGamepads());
  let lookSettings = options.look;

  const raw = new Map<string, RawButton>();
  const button = (code: string): RawButton => {
    let b = raw.get(code);
    if (!b) {
      b = { down: false, tapped: false, value: 0 };
      raw.set(code, b);
    }
    return b;
  };
  const padButtons = PAD_BUTTONS.map((name) => button(`pad:${name}`));
  const mouseButtons = MOUSE_CODES.map(button);
  const wheelUp = button('wheel:up');
  const wheelDown = button('wheel:down');
  // Buttons whose `tapped` latch is set; cleared by the next poll.
  const tapped: RawButton[] = [];

  // Bindings resolve to the raw buttons themselves, so a poll is plain array iteration.
  let bound: (readonly RawButton[])[] = [];
  let boundKeys: ReadonlySet<string> = new Set();
  const setBindings = (bindings: Bindings<A>): void => {
    bound = actions.map((action) => bindings[action].map(button));
    boundKeys = new Set(
      actions.flatMap((action) =>
        bindings[action].filter((code: InputCode) => code.startsWith('key:')),
      ),
    );
  };
  setBindings(options.bindings);

  const held = new Uint8Array(count);
  const pressed = new Uint8Array(count);
  const released = new Uint8Array(count);
  const value = new Float32Array(count);
  const injectedHeld = new Uint8Array(count);
  const injectedTap = new Uint8Array(count);

  const look = { x: 0, y: 0 };
  const leftStick: Vec2Out = { x: 0, y: 0 };
  const rightStick: Vec2Out = { x: 0, y: 0 };
  let mouseX = 0;
  let mouseY = 0;
  let prevMouseX = 0;
  let prevMouseY = 0;
  let injectedLookX = 0;
  let injectedLookY = 0;
  let wheelPx = 0;
  // getGamepads() allocates; skip it until a pad has connected.
  let padsConnected = 0;
  let device: InputDevice = 'keyboard';

  const press = (b: RawButton, v: number): void => {
    b.value = v;
    if (b.down) return;
    b.down = true;
    if (!b.tapped) {
      b.tapped = true;
      tapped.push(b);
    }
  };
  const tap = (b: RawButton): void => {
    b.value = 1;
    if (!b.tapped) {
      b.tapped = true;
      tapped.push(b);
    }
  };

  const readGamepad = (dtS: number): void => {
    const pad = padsConnected > 0 ? pickGamepad(getGamepads()) : null;
    for (let i = 0; i < padButtons.length; i++) {
      const b = padButtons[i] as RawButton;
      const source = pad?.buttons[i];
      const trigger = i === PAD_LT || i === PAD_RT;
      const travel = source?.value ?? 0;
      b.down = source ? (trigger ? travel >= tuning.triggerThreshold : source.pressed) : false;
      b.value = b.down ? (trigger ? travel : 1) : 0;
      if (b.down) device = 'gamepad';
    }
    if (!pad) {
      leftStick.x = leftStick.y = rightStick.x = rightStick.y = 0;
      return;
    }
    // Standard mapping: axes 0/1 left stick, 2/3 right stick, +y pointing down.
    radialDeadzone(pad.axes[0] ?? 0, -(pad.axes[1] ?? 0), tuning.stickDeadzone, leftStick);
    radialDeadzone(pad.axes[2] ?? 0, -(pad.axes[3] ?? 0), tuning.stickDeadzone, rightStick);
    if (leftStick.x !== 0 || leftStick.y !== 0 || rightStick.x !== 0 || rightStick.y !== 0) {
      device = 'gamepad';
    }
    const rate = tuning.padLookRadPerS * dtS;
    rightStick.x = responseCurve(rightStick.x, tuning.padLookExponent) * rate;
    rightStick.y = responseCurve(rightStick.y, tuning.padLookExponent) * rate;
  };

  const poll = (dtS: number): void => {
    readGamepad(dtS);

    for (let i = 0; i < count; i++) {
      let active = injectedHeld[i] === 1 || injectedTap[i] === 1;
      let v = active ? 1 : 0;
      const buttons = bound[i] ?? [];
      for (let j = 0; j < buttons.length; j++) {
        const b = buttons[j] as RawButton;
        if (!b.down && !b.tapped) continue;
        active = true;
        if (b.value > v) v = b.value;
      }
      const was = held[i] === 1;
      held[i] = active ? 1 : 0;
      pressed[i] = active && !was ? 1 : 0;
      released[i] = !active && was ? 1 : 0;
      value[i] = v;
    }
    injectedTap.fill(0);
    for (let i = 0; i < tapped.length; i++) (tapped[i] as RawButton).tapped = false;
    tapped.length = 0;

    let mx = mouseX;
    let my = mouseY;
    if (lookSettings.smoothing) {
      mx = (mouseX + prevMouseX) / 2;
      my = (mouseY + prevMouseY) / 2;
    }
    prevMouseX = mouseX;
    prevMouseY = mouseY;
    mouseX = 0;
    mouseY = 0;
    const s = lookSettings.sensitivity;
    // Screen y grows downward: moving the mouse up (negative movementY) looks up.
    const lookY = (-my * tuning.mouseRadPerPx + rightStick.y) * s;
    look.x = (mx * tuning.mouseRadPerPx + rightStick.x) * s + injectedLookX;
    look.y = (lookSettings.invertY ? -lookY : lookY) + injectedLookY;
    injectedLookX = 0;
    injectedLookY = 0;
  };

  const reset = (): void => {
    for (const b of raw.values()) b.down = false;
    injectedHeld.fill(0);
    mouseX = mouseY = prevMouseX = prevMouseY = wheelPx = 0;
  };

  const onKeyDown = (event: KeyboardEvent): void => {
    const code = `key:${event.code}`;
    // Under pointer lock, keep bound keys from scrolling the page (Space) or moving focus (Tab).
    // Ctrl+W and friends can't be prevented, which is why no default binding uses Ctrl.
    if (boundKeys.has(code) && isPointerLocked()) event.preventDefault();
    device = 'keyboard';
    if (!event.repeat) press(button(code), 1);
  };
  const onKeyUp = (event: KeyboardEvent): void => {
    const b = raw.get(`key:${event.code}`);
    if (b) b.down = false;
  };
  const onMouseDown = (event: MouseEvent): void => {
    // Unlocked clicks belong to the page (re-acquiring the lock), not the game.
    const b = mouseButtons[event.button];
    if (b && isPointerLocked()) {
      device = 'keyboard';
      press(b, 1);
    }
  };
  const onMouseUp = (event: MouseEvent): void => {
    const b = mouseButtons[event.button];
    if (b) b.down = false;
  };
  const onMouseMove = (event: MouseEvent): void => {
    if (!isPointerLocked()) return;
    if (event.movementX !== 0 || event.movementY !== 0) device = 'keyboard';
    mouseX += event.movementX;
    mouseY += event.movementY;
  };
  const onWheel = (event: WheelEvent): void => {
    if (!isPointerLocked()) return;
    const unit = event.deltaMode === 1 ? WHEEL_LINE_PX : event.deltaMode === 2 ? WHEEL_PAGE_PX : 1;
    const px = event.deltaY * unit;
    if (Math.sign(px) !== Math.sign(wheelPx)) wheelPx = 0;
    wheelPx += px;
    // Trackpads send many small deltas; accumulate them into notches.
    while (Math.abs(wheelPx) >= tuning.wheelNotchPx) {
      tap(wheelPx > 0 ? wheelDown : wheelUp);
      wheelPx -= Math.sign(wheelPx) * tuning.wheelNotchPx;
    }
  };
  const onContextMenu = (event: MouseEvent): void => {
    if (isPointerLocked()) event.preventDefault();
  };
  const onPadConnected = (): void => {
    padsConnected += 1;
  };
  const onPadDisconnected = (): void => {
    padsConnected = Math.max(0, padsConnected - 1);
  };

  const attach = (target: InputEventTarget): (() => void) => {
    // A pad the browser announced earlier (on the title, before a retry) fires no new event:
    // count those already there (P18.6).
    padsConnected = 0;
    try {
      for (const p of getGamepads()) if (p?.connected) padsConnected += 1;
    } catch {
      // No Gamepad API here (an insecure context): nothing to count.
    }
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('mousedown', onMouseDown);
    target.addEventListener('mouseup', onMouseUp);
    target.addEventListener('mousemove', onMouseMove);
    target.addEventListener('wheel', onWheel, { passive: true });
    target.addEventListener('contextmenu', onContextMenu);
    target.addEventListener('blur', reset);
    target.addEventListener('gamepadconnected', onPadConnected);
    target.addEventListener('gamepaddisconnected', onPadDisconnected);
    return () => {
      target.removeEventListener('keydown', onKeyDown);
      target.removeEventListener('keyup', onKeyUp);
      target.removeEventListener('mousedown', onMouseDown);
      target.removeEventListener('mouseup', onMouseUp);
      target.removeEventListener('mousemove', onMouseMove);
      target.removeEventListener('wheel', onWheel);
      target.removeEventListener('contextmenu', onContextMenu);
      target.removeEventListener('blur', reset);
      target.removeEventListener('gamepadconnected', onPadConnected);
      target.removeEventListener('gamepaddisconnected', onPadDisconnected);
      padsConnected = 0;
      reset();
    };
  };

  const at = (action: A): number => indexOf.get(action) ?? -1;

  return {
    poll,
    pressed: (action) => pressed[at(action)] === 1,
    held: (action) => held[at(action)] === 1,
    released: (action) => released[at(action)] === 1,
    value: (action) => value[at(action)] ?? 0,
    look,
    leftStick,
    get device() {
      return device;
    },
    setBindings,
    setLook: (next) => {
      lookSettings = next;
    },
    inject: {
      press: (action) => {
        const i = at(action);
        if (i !== -1) injectedTap[i] = 1;
      },
      hold: (action) => {
        const i = at(action);
        if (i !== -1) injectedHeld[i] = 1;
      },
      release: (action) => {
        const i = at(action);
        if (i !== -1) injectedHeld[i] = 0;
      },
      releaseAll: () => injectedHeld.fill(0),
      look: (xRad, yRad) => {
        injectedLookX += xRad;
        injectedLookY += yRad;
      },
    },
    attach,
    reset,
    heldActions: () => actions.filter((_, i) => held[i] === 1),
  };
}

/** Polls `input` at the start of every frame, paused or not (menus may read it). */
export function createInputSystem<A extends string>(input: Input<A>): System {
  return {
    id: 'input.poll',
    phase: 'input',
    enabled: true,
    update: (ctx) => input.poll(ctx.frameDtS),
  };
}
