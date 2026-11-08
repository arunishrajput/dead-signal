import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';

export type DocumentReaderProps = {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
};

/**
 * The documents reader (P11.6, GDD §10): shown while `play.overlay` has a document open (its
 * subject a document id, or null for the letters folder). Stub until P11.6's brief.
 */
export function DocumentReader(_props: DocumentReaderProps): ReactElement | null {
  return null;
}
