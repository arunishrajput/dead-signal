import type { PlayStores } from '@game/stores/play-stores';
import type { ReactElement } from 'react';

export type BholaMapProps = { readonly play: PlayStores };

/**
 * Bhola's hand-drawn map (P11.8, GDD §11): shown while `play.overlay` has the map open (held in
 * real time; no player arrow except near a known landmark). Stub until P11.8's brief.
 */
export function BholaMap(_props: BholaMapProps): ReactElement | null {
  return null;
}
