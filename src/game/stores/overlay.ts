import type { OverlayId } from '@content/tuning/overlays';
import { OVERLAY_TUNING } from '@content/tuning/overlays';

/** An overlay and what it shows (examine: an item id; document: a document id). */
export type Overlay = { readonly id: OverlayId; readonly subject: string | null };

/** What opens and closes overlays from play: the toggle actions and Esc. */
export type OverlayAction = 'inventory' | 'map' | 'journal' | 'escape';

/**
 * The overlay after an action (pure, P11.3b): `inventory` (Tab, I) toggles the jhola, from the
 * map too; `journal` (J, P15.1) toggles the diary likewise; `map` (M) toggles the map, never over
 * another overlay; `escape` closes whatever is
 * open (examine and a document go back to the jhola they were opened from, when `from` says so).
 */
export function nextOverlay(
  open: Overlay | null,
  action: OverlayAction,
  from: OverlayId | null = null,
): Overlay | null {
  switch (action) {
    case 'inventory':
      if (open?.id === 'jhola') return null;
      if (open === null || open.id === 'map') return { id: 'jhola', subject: null };
      return open;
    case 'journal':
      if (open?.id === 'journal') return null;
      if (open === null || open.id === 'map') return { id: 'journal', subject: null };
      return open;
    case 'map':
      if (open?.id === 'map') return null;
      return open === null ? { id: 'map', subject: null } : open;
    case 'escape':
      if (open === null) return null;
      if ((open.id === 'examine' || open.id === 'document') && from === 'jhola') {
        return { id: 'jhola', subject: null };
      }
      return null;
  }
}

export function pausesWorld(open: Overlay | null): boolean {
  return open !== null && OVERLAY_TUNING[open.id].pausesWorld;
}

export function wantsCursor(open: Overlay | null): boolean {
  return open !== null && OVERLAY_TUNING[open.id].cursor;
}
