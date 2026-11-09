import { useEffect, useRef } from 'react';
import type { MenuNav } from './menu-pad';
import { createPadRepeat, heldMask, pickPad } from './menu-pad';

export type { MenuNav } from './menu-pad';

/**
 * A gamepad for a menu outside the game (P12.5; the pause menu reuses it, P12.7): while mounted
 * and `enabled`, polls `navigator.getGamepads()` once per animation frame and calls `onNav` for
 * each press, and again while a direction is held (`menu-pad.ts`). Whatever is held when it starts
 * is ignored until released. Nothing renders: `onNav` runs only when the pad does something.
 */
export function useMenuPad(onNav: (nav: MenuNav) => void, enabled = true): void {
  const handler = useRef(onNav);
  useEffect(() => {
    handler.current = onNav;
  }, [onNav]);

  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('getGamepads' in navigator)) return;
    const repeat = createPadRepeat();
    const emit = (nav: MenuNav): void => handler.current(nav);
    let frame = 0;
    const poll = (nowMs: number): void => {
      frame = requestAnimationFrame(poll);
      repeat.update(heldMask(pickPad(navigator.getGamepads())), nowMs, emit);
    };
    frame = requestAnimationFrame(poll);
    return () => cancelAnimationFrame(frame);
  }, [enabled]);
}
