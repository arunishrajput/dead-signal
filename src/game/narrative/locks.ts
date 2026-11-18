import { isFlagKey } from '@content/narrative/flags';
import { COMBINATION_LOCKS, lockForSpot, opens } from '@content/narrative/locks';
import type { GameEventBus } from '@game/events';
import type { OverlayStore } from '@game/stores/overlay.store';
import { openOverlay } from '@game/stores/overlay.store';
import type { Narrative } from './narrative';

/** What the lock overlay may call while a game is mounted (`play.ports.locks`). */
export type LockPort = {
  /** The wheels read `digits` now: true when that opens the lock (its flag set, its click). */
  set(id: string, digits: readonly number[]): boolean;
  /** How many wheels the lock has and in which numerals, or null for an unknown id. */
  describe(id: string): { readonly wheels: number; readonly numerals: string } | null;
};

const WHEEL_CLICK = 'sfx/click-metal-01';
const SPRING = 'sfx/latch-metal-01';

/**
 * The story's combination locks (P17.1, `content/narrative/locks.ts`): using a lock's spot opens
 * the `lock` overlay over it (unless it's open already); the overlay turns the wheels through the
 * port, and the code sets the lock's flag (the door follows through `DOOR_OPENINGS`) and emits
 * `lock:opened`. Each wheel turn clicks where the lock is.
 */
export function attachLocks(deps: {
  readonly events: GameEventBus;
  readonly overlay: OverlayStore;
  readonly narrative: Narrative;
}): { readonly port: LockPort; dispose(): void } {
  const where = new Map<string, { x: number; y: number; z: number }>();
  const isOpen = (flag: string): boolean => deps.narrative.flag(flag) === true;
  const sound = (asset: string, id: string, gain: number): void => {
    const pos = where.get(id) ?? null;
    deps.events.emit('sound:requested', { asset, pos, gain, falloff: 'voice' });
  };
  const remove = deps.events.on('interactable:used', (e) => {
    const lock = lockForSpot(e.id);
    if (!lock || isOpen(lock.flag)) return;
    where.set(lock.id, { x: e.pos.x, y: e.pos.y, z: e.pos.z });
    openOverlay(deps.overlay, 'lock', lock.id);
  });
  const port: LockPort = {
    set(id, digits) {
      const lock = COMBINATION_LOCKS.find((l) => l.id === id);
      if (!lock) return false;
      if (isOpen(lock.flag)) return true;
      if (!opens(lock, digits)) {
        sound(WHEEL_CLICK, id, 0.35);
        return false;
      }
      if (isFlagKey(lock.flag)) deps.narrative.setFlag(lock.flag);
      sound(SPRING, id, 0.9);
      const pos = where.get(id) ?? { x: 0, y: 0, z: 0 };
      deps.events.emit('lock:opened', { id, pos });
      return true;
    },
    describe(id) {
      const lock = COMBINATION_LOCKS.find((l) => l.id === id);
      return lock ? { wheels: lock.code.length, numerals: lock.numerals } : null;
    },
  };
  return { port, dispose: remove };
}
