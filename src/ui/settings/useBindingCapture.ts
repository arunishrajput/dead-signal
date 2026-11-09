import type { ActionId } from '@content/input/bindings';
import type { InputCode } from '@engine/input';
import { useEffect, useRef } from 'react';
import {
  firstPad,
  isPressed,
  keyCode,
  mouseCode,
  PAD_ORDER,
  padCode,
  readGamepads,
  wheelCode,
} from './bindings-model';

/** After a mouse button is captured, the rest of its press is swallowed for at most this long. */
const SWALLOW_CLICK_MS = 800;
/** After a wheel notch is captured, the rest of the flick is swallowed (no panel scroll). */
const SWALLOW_WHEEL_MS = 400;
/** A captured key's keyup is swallowed (Space would click the focused button) until this. */
const SWALLOW_KEYUP_MS = 3000;

/** Elements marked so (the capture's Cancel button) keep their clicks. */
const CANCEL = '[data-capture-cancel]';

const block = (event: Event): void => {
  event.preventDefault();
  event.stopPropagation();
};

/**
 * Blocks `type` events at the window (capture phase) for `ms`; with `only`, just the first event
 * it accepts. Outlives the capture on purpose: the events it blocks come after the capture ended.
 */
function swallow(type: string, ms: number, only?: (event: Event) => boolean): void {
  const remove = (): void => {
    window.clearTimeout(timer);
    window.removeEventListener(type, handler, true);
  };
  const handler = (event: Event): void => {
    if (only && !only(event)) return;
    block(event);
    if (only) remove();
  };
  const timer = window.setTimeout(remove, ms);
  window.addEventListener(type, handler, { capture: true, passive: false });
}

/**
 * The rebind capture (P12.6): while `capturing` names an action, the next key, mouse button,
 * wheel notch or pad button is its new binding (`onCode`); Esc or the pad's Start cancel
 * (`onCancel`). Everything is taken at the window in the capture phase, so no other listener (the
 * menu's keys, the pause controls, the game's input) sees it, and the browser's defaults (Tab
 * moving focus, a right-click menu, the panel scrolling) don't happen. The pad is polled once an
 * animation frame; buttons already down when the capture started count only after a release.
 */
export function useBindingCapture(
  capturing: ActionId | null,
  onCode: (action: ActionId, code: InputCode) => void,
  onCancel: () => void,
): void {
  const handlers = useRef({ onCode, onCancel });
  handlers.current = { onCode, onCancel };

  useEffect(() => {
    if (!capturing) return;
    const action = capturing;
    let done = false;
    let frame = 0;
    const finish = (code: InputCode | null): void => {
      if (done) return;
      done = true;
      if (code) handlers.current.onCode(action, code);
      else handlers.current.onCancel();
    };

    const onKeyDown = (event: KeyboardEvent): void => {
      block(event);
      if (event.repeat || done) return;
      const cancel = event.code === 'Escape' || event.key === 'Escape';
      const code = cancel ? null : keyCode(event.code);
      if (!cancel && !code) return;
      const pressed = event.code;
      swallow('keyup', SWALLOW_KEYUP_MS, (e) => e instanceof KeyboardEvent && e.code === pressed);
      finish(code);
    };
    const onMouseDown = (event: MouseEvent): void => {
      if (event.target instanceof Element && event.target.closest(CANCEL)) {
        return;
      }
      block(event);
      const code = mouseCode(event.button);
      if (!code || done) return;
      // The rest of that press (its mouseup, click or context menu), not other clicks.
      const button = event.button;
      const same = (e: Event): boolean => e instanceof MouseEvent && e.button === button;
      for (const type of ['mouseup', 'click', 'auxclick', 'contextmenu']) {
        swallow(type, SWALLOW_CLICK_MS, same);
      }
      finish(code);
    };
    const onWheel = (event: WheelEvent): void => {
      block(event);
      const code = wheelCode(event.deltaY);
      if (!code || done) return;
      swallow('wheel', SWALLOW_WHEEL_MS);
      finish(code);
    };

    // The pad: edges against what was down at the start (the A that pressed Add).
    const was: boolean[] = [];
    let primed = false;
    const poll = (): void => {
      const pad = firstPad(readGamepads());
      if (pad) {
        for (let i = 0; i < pad.buttons.length; i++) {
          const button = pad.buttons[i];
          const now = button !== undefined && isPressed(button);
          if (primed && now && !was[i]) {
            if (PAD_ORDER[i] === 'start') finish(null);
            else {
              const code = padCode(i);
              if (code) finish(code);
            }
          }
          was[i] = now;
        }
      }
      primed = true;
      if (!done) frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);

    const options = { capture: true, passive: false } as const;
    window.addEventListener('keydown', onKeyDown, options);
    window.addEventListener('mousedown', onMouseDown, options);
    window.addEventListener('contextmenu', block, options);
    window.addEventListener('wheel', onWheel, options);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('mousedown', onMouseDown, true);
      window.removeEventListener('contextmenu', block, true);
      window.removeEventListener('wheel', onWheel, true);
    };
  }, [capturing]);
}
