import type { SettingsStore } from '@game/stores/settings.store';
import { SettingsMenu } from '@ui/settings/SettingsMenu';
import type { ReactElement } from 'react';

export type SettingsScreenProps = {
  readonly settings: SettingsStore;
  /** Opened from the pause menu: the game scene is mounted behind it (live previews). */
  readonly inGame: boolean;
  readonly onClose: () => void;
};

/** The settings menu (P12.6): the service card in `ui/settings`, from the title or the pause. */
export function SettingsScreen({ settings, inGame, onClose }: SettingsScreenProps): ReactElement {
  return <SettingsMenu settings={settings} inGame={inGame} onClose={onClose} />;
}
