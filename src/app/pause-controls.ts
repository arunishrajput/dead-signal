import { log } from '@engine/core/log';
import type { FlowStore } from '@game/stores/flow.store';

const inputLog = log.logger('input');

/**
 * After Esc releases pointer lock, some browsers also deliver the Esc keydown. Ignoring Esc this
 * soon after an unlock stops that keydown from immediately un-pausing.
 */
const ESC_AFTER_UNLOCK_MS = 250;

/** Best effort: the browser may refuse (no user gesture, cooldown after Esc, headless). */
export function requestPointerLock(target: HTMLElement | null): void {
  if (!target || document.pointerLockElement === target) return;
  try {
    target.requestPointerLock().catch((error: unknown) => {
      inputLog.debug('pointer lock refused', error);
    });
  } catch (error) {
    inputLog.debug('pointer lock unavailable', error);
  }
}

/**
 * Esc and pointer-lock loss pause the game (ARCHITECTURE §11); Esc while paused resumes, and a
 * click on the canvas re-acquires a lost lock while playing. Leaving `playing` for any reason
 * releases the lock, so menus always get a cursor.
 */
export function installPauseControls(
  flow: FlowStore,
  getCanvas: () => HTMLCanvasElement | null,
): () => void {
  let locked = false;
  let unlockedAt = Number.NEGATIVE_INFINITY;

  const onLockChange = (): void => {
    const nowLocked = document.pointerLockElement !== null;
    if (locked && !nowLocked) {
      unlockedAt = performance.now();
      flow.getState().send('pause');
    }
    locked = nowLocked;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || event.repeat) return;
    if (performance.now() - unlockedAt < ESC_AFTER_UNLOCK_MS) return;
    const { state, send } = flow.getState();
    if (state === 'playing') send('pause');
    else if (state === 'paused') {
      requestPointerLock(getCanvas());
      send('resume');
    }
  };
  const onClick = (event: MouseEvent): void => {
    const canvas = getCanvas();
    if (canvas && event.target === canvas && flow.getState().state === 'playing') {
      requestPointerLock(canvas);
    }
  };
  const onLockError = (): void => inputLog.debug('pointer lock error');
  const unsubscribe = flow.subscribe((next, prev) => {
    if (prev.state === 'playing' && next.state !== 'playing' && document.pointerLockElement) {
      document.exitPointerLock();
    }
  });

  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('pointerlockerror', onLockError);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('click', onClick);
  return () => {
    unsubscribe();
    document.removeEventListener('pointerlockchange', onLockChange);
    document.removeEventListener('pointerlockerror', onLockError);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('click', onClick);
  };
}
