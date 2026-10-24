import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement } from 'react';
import { useId } from 'react';
import { useStore } from 'zustand';
import styles from './Screen.module.css';

type BootScreenProps = {
  /** False while capabilities are still being detected. */
  readonly ready: boolean;
  readonly settings: SettingsStore;
  readonly onContinue: () => void;
};

/** Boot: capability check, then the content and photosensitivity warning (PRD §6.5, GDD §14). */
export function BootScreen({ ready, settings, onContinue }: BootScreenProps): ReactElement {
  const s = en.boot;
  const checkboxId = useId();
  const photosensitivity = useStore(settings, (state) => state.accessibility.photosensitivity);

  return (
    <main className={styles.screen} data-testid="boot-screen">
      <div className={styles.panel}>
        <p className={styles.wordmark}>{s.title}</p>
        {ready ? (
          <>
            <h1 className={styles.title}>{s.warningTitle}</h1>
            <p>{s.content}</p>
            <p>{s.photosensitivity}</p>
            <label className={styles.check} htmlFor={checkboxId}>
              <input
                id={checkboxId}
                type="checkbox"
                checked={photosensitivity}
                onChange={(e) =>
                  settings
                    .getState()
                    .update({ accessibility: { photosensitivity: e.target.checked } })
                }
              />
              <span>{s.photosensitivityToggle}</span>
            </label>
            <p className={styles.hint}>{s.photosensitivityHint}</p>
            <p className={styles.hint}>{s.headphones}</p>
            {/* biome-ignore lint/a11y/noAutofocus: the only action on a modal start screen. */}
            <button type="button" className={styles.button} onClick={onContinue} autoFocus>
              {s.continue}
            </button>
          </>
        ) : (
          <p className={styles.hint} role="status">
            {s.checking}
          </p>
        )}
      </div>
    </main>
  );
}
