import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import styles from './Screen.module.css';

export type SettingsScreenProps = {
  readonly settings: SettingsStore;
  /** Opened from the pause menu: the game scene is mounted behind it (live previews). */
  readonly inGame: boolean;
  readonly onClose: () => void;
};

/** The settings menu (placeholder until P12.6). */
export function SettingsScreen({ onClose }: SettingsScreenProps): ReactElement {
  const s = en.settings;
  return (
    <main className={styles.screen} data-testid="settings-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.title}</h1>
        {/* biome-ignore lint/a11y/noAutofocus: the only action on the placeholder. */}
        <button type="button" className={styles.button} onClick={onClose} autoFocus>
          {s.back}
        </button>
      </div>
    </main>
  );
}
