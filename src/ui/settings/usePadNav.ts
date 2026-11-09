import { useEffect, useRef, useState } from 'react';
import { firstPad, readGamepads } from './bindings-model';
import type { NavAction } from './menu-nav';
import { createHeld, createPadNavState, readPadNav, stepPadNav } from './menu-nav';

/**
 * Polls the first gamepad once an animation frame while `enabled` (the menu is open and no rebind
 * capture is waiting) and turns its d-pad, stick, A, B and shoulders into menu actions. Nothing
 * reaches React per frame: only actions, and `padSeen` once, the first time a pad shows up (the
 * card's hint line switches to the pad's buttons).
 */
export function usePadNav(
  enabled: boolean,
  onAction: (action: NavAction, fromPad: true) => void,
): boolean {
  const [padSeen, setPadSeen] = useState(false);
  const handler = useRef(onAction);
  handler.current = onAction;

  useEffect(() => {
    if (!enabled) return;
    const state = createPadNavState();
    const held = createHeld();
    const emit = (action: NavAction): void => handler.current(action, true);
    let seen = false;
    let frame = 0;
    const poll = (now: number): void => {
      const pad = firstPad(readGamepads());
      if (pad && !seen) {
        seen = true;
        setPadSeen(true);
      }
      stepPadNav(state, readPadNav(pad, held), now, emit);
      frame = requestAnimationFrame(poll);
    };
    frame = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(frame);
  }, [enabled]);

  return padSeen;
}
