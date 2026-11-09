import { log } from '@engine/core/log';
import type { FlowStore } from '@game/stores/flow.store';
import { wantsCursor } from '@game/stores/overlay';
import type { OverlayStore } from '@game/stores/overlay.store';
import { applyOverlayAction, closeOverlay } from '@game/stores/overlay.store';

const inputLog = log.logger('input');

/**
 * After Esc releases pointer lock, some browsers also deliver the Esc keydown. Ignoring Esc this
 * soon after an unlock stops that keydown from immediately un-pausing.
 */
const ESC_AFTER_UNLOCK_MS = 250;

/**
 * Best effort: the browser may refuse (no user gesture, cooldown after Esc, headless). `raw` asks
 * for unadjusted movement (the Raw mouse input setting); where that isn't supported, a plain lock.
 */
export function requestPointerLock(target: HTMLElement | null, raw = false): void {
  if (!target || document.pointerLockElement === target) return;
  const plain = (): void => {
    target.requestPointerLock().catch((error: unknown) => {
      inputLog.debug('pointer lock refused', error);
    });
  };
  try {
    if (!raw) {
      plain();
      return;
    }
    target.requestPointerLock({ unadjustedMovement: true }).catch((error: unknown) => {
      if (error instanceof DOMException && error.name === 'NotSupportedError') {
        inputLog.debug('raw mouse input unsupported; locking without it');
        plain();
      } else inputLog.debug('pointer lock refused', error);
    });
  } catch (error) {
    inputLog.debug('pointer lock unavailable', error);
  }
}

/**
 * Esc and pointer-lock loss pause the game (ARCHITECTURE §11); Esc while paused resumes, and a
 * click on the canvas re-acquires a lost lock while playing. Leaving `playing` for any reason
 * releases the lock, so menus always get a cursor. Overlays (P11.3b): one that wants the cursor
 * (the jhola, examine, a document) releases the lock without pausing and takes it back when it
 * closes (Tab or I is a user gesture; Esc isn't, so after an Esc a click on the game takes it
 * back); Esc closes an overlay before it pauses anything.
 */
export function installPauseControls(
  flow: FlowStore,
  getCanvas: () => HTMLCanvasElement | null,
  overlay: OverlayStore,
  rawMouse: () => boolean = () => false,
): () => void {
  const lock = (): void => requestPointerLock(getCanvas(), rawMouse());
  let locked = false;
  let unlockedAt = Number.NEGATIVE_INFINITY;

  const onLockChange = (): void => {
    const nowLocked = document.pointerLockElement !== null;
    if (locked && !nowLocked && !wantsCursor(overlay.getState().open)) {
      unlockedAt = performance.now();
      // The map is held in play: it goes away with the pause.
      closeOverlay(overlay);
      flow.getState().send('pause');
    }
    locked = nowLocked;
  };
  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.code !== 'Escape' || event.repeat) return;
    if (performance.now() - unlockedAt < ESC_AFTER_UNLOCK_MS) return;
    const { state, send } = flow.getState();
    if (state === 'playing' && overlay.getState().open !== null) {
      applyOverlayAction(overlay, 'escape');
    } else if (state === 'playing') send('pause');
    else if (state === 'paused') {
      lock();
      send('resume');
    }
  };
  const onClick = (event: MouseEvent): void => {
    const canvas = getCanvas();
    if (
      canvas &&
      event.target === canvas &&
      flow.getState().state === 'playing' &&
      !wantsCursor(overlay.getState().open)
    ) {
      lock();
    }
  };
  const onLockError = (): void => inputLog.debug('pointer lock error');
  const unsubscribe = [
    flow.subscribe((next, prev) => {
      if (prev.state === 'playing' && next.state !== 'playing' && document.pointerLockElement) {
        document.exitPointerLock();
      }
    }),
    overlay.subscribe((next, prev) => {
      const wanted = wantsCursor(next.open);
      const was = wantsCursor(prev.open);
      if (wanted && !was && document.pointerLockElement) document.exitPointerLock();
      else if (!wanted && was && flow.getState().state === 'playing') lock();
    }),
  ];

  document.addEventListener('pointerlockchange', onLockChange);
  document.addEventListener('pointerlockerror', onLockError);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('click', onClick);
  return () => {
    for (const u of unsubscribe) u();
    document.removeEventListener('pointerlockchange', onLockChange);
    document.removeEventListener('pointerlockerror', onLockError);
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('click', onClick);
  };
}
