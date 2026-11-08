import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useState } from 'react';
import { useStore } from 'zustand';
import { JholaPanel } from './JholaPanel';

export type JholaProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
};

/**
 * The jhola (P11.4, GDD §7.10, §11): the inventory overlay. Shown while `play.overlay` has the
 * jhola open (a fresh panel each time: a combine never lingers; the selection is remembered); uses
 * and combines through `play.ports.inventory`.
 */
export function Jhola({ play, settings }: JholaProps): ReactElement | null {
  const open = useStore(play.overlay, (s) => s.open?.id === 'jhola');
  // The selection survives a trip to examine or the letters and back (mounted while playing).
  const [memory] = useState(() => ({ key: null as string | null }));
  return open ? <JholaPanel play={play} settings={settings} memory={memory} /> : null;
}
