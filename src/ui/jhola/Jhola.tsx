import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';

export type JholaProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
};

/**
 * The jhola (P11.4, GDD §7.10, §11): the inventory overlay. Shown while `play.overlay` has the
 * jhola open; uses and combines through `play.ports.inventory`. Stub until P11.4's brief.
 */
export function Jhola(_props: JholaProps): ReactElement | null {
  return null;
}
