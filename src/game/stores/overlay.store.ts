import type { OverlayId } from '@content/tuning/overlays';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';
import type { Overlay, OverlayAction } from './overlay';
import { nextOverlay } from './overlay';

/** Menu navigation from a gamepad while an overlay with a cursor is open. */
export type NavDir = 'up' | 'down' | 'left' | 'right' | 'confirm' | 'back' | 'alt';

/**
 * The overlay over play (P11.3b): which is open, what it shows, where it was opened from, and the
 * latest gamepad navigation (`seq` counts presses, so the same direction twice still changes it).
 * The keyboard and the mouse reach the overlay's DOM directly; a gamepad's buttons are actions,
 * so the `ui.overlays` system turns them into `nav`.
 */
export type OverlayView = {
  readonly open: Overlay | null;
  /** The overlay this one was opened from (examine from the jhola), or null. */
  readonly from: OverlayId | null;
  readonly nav: { readonly seq: number; readonly dir: NavDir | null };
};

export type OverlayStore = StoreApi<OverlayView>;

export const INITIAL_OVERLAY: OverlayView = { open: null, from: null, nav: { seq: 0, dir: null } };

export function createOverlayStore(): OverlayStore {
  return createStore<OverlayView>()(() => INITIAL_OVERLAY);
}

/** Opens `id` showing `subject` (from the overlay open now, if any). */
export function openOverlay(
  store: OverlayStore,
  id: OverlayId,
  subject: string | null = null,
): void {
  const { open } = store.getState();
  store.setState({ open: { id, subject }, from: open && open.id !== id ? open.id : null });
}

/** Applies a toggle action or Esc. */
export function applyOverlayAction(store: OverlayStore, action: OverlayAction): void {
  const { open, from } = store.getState();
  const next = nextOverlay(open, action, from);
  if (next === open) return;
  store.setState({ open: next, from: next && next.id === 'jhola' ? null : from });
}

export function closeOverlay(store: OverlayStore): void {
  if (store.getState().open !== null) store.setState({ open: null, from: null });
}

export function navigate(store: OverlayStore, dir: NavDir): void {
  store.setState({ nav: { seq: store.getState().nav.seq + 1, dir } });
}
