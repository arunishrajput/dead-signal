import type { ActionId } from '@content/input/bindings';
import type { OverlayId } from '@content/tuning/overlays';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { InputDevice } from '@engine/input';
import type { FlowStore } from '@game/stores/flow.store';
import { wantsCursor } from '@game/stores/overlay';
import type { NavDir, OverlayStore } from '@game/stores/overlay.store';
import {
  applyOverlayAction,
  closeOverlay,
  navigate,
  openOverlay,
} from '@game/stores/overlay.store';

/** A gamepad's buttons as menu navigation (their actions in the default pad bindings). */
const PAD_NAV: readonly (readonly [ActionId, NavDir])[] = [
  ['tuneUp', 'up'],
  ['tuneDown', 'down'],
  ['leanLeft', 'left'],
  ['leanRight', 'right'],
  ['jump', 'confirm'],
  ['crouch', 'back'],
  ['interact', 'alt'],
];

/**
 * `ui.overlays` (input phase, after the poll; it runs while the world is paused): while playing,
 * `inventory` toggles the jhola, `journal` the diary and `map` the map (`nextOverlay`); while an overlay with a cursor
 * is open, a gamepad's buttons become `nav` in the overlay store (keys and the mouse reach the
 * overlay's DOM themselves). Esc is the pause controls' (app): it closes an overlay first.
 * Debug: `__DS__.overlay.{open(id, subject?), close(), nav(dir)}`, `__DS__.state().overlay`.
 */
export function registerOverlayControls(
  scheduler: Scheduler,
  deps: {
    readonly input: {
      pressed(action: ActionId): boolean;
      readonly device: InputDevice;
    };
    readonly overlay: OverlayStore;
    readonly flow: FlowStore;
  },
): () => void {
  const { input, overlay, flow } = deps;
  const removers = [
    exposeDebug('overlay', {
      open: (id: OverlayId, subject: string | null = null) => openOverlay(overlay, id, subject),
      close: () => closeOverlay(overlay),
      nav: (dir: NavDir) => navigate(overlay, dir),
    }),
    exposeDebugState('overlay', () => {
      const { open, from } = overlay.getState();
      return { open: open?.id ?? null, subject: open?.subject ?? null, from };
    }),
  ];
  const remove = scheduler.register({
    id: 'ui.overlays',
    phase: 'input',
    order: 10,
    enabled: true,
    update: () => {
      if (flow.getState().state !== 'playing') return;
      if (input.pressed('inventory')) applyOverlayAction(overlay, 'inventory');
      else if (input.pressed('journal')) applyOverlayAction(overlay, 'journal');
      else if (input.pressed('map')) applyOverlayAction(overlay, 'map');
      if (input.device !== 'gamepad' || !wantsCursor(overlay.getState().open)) return;
      for (const [action, dir] of PAD_NAV) if (input.pressed(action)) navigate(overlay, dir);
    },
  });
  return () => {
    remove();
    for (const r of removers) r();
  };
}
