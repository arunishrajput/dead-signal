import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import styles from './Screen.module.css';

type PauseScreenProps = {
  readonly onResume: () => void;
};

/** Pause menu placeholder; the static-filled radio dial replaces it in P12 (GDD §11). */
export function PauseScreen({ onResume }: PauseScreenProps): ReactElement {
  const s = en.pause;
  return (
    <main className={`${styles.screen} ${styles.overlay}`} data-testid="pause-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.title}</h1>
        <p className={styles.hint}>{s.hint}</p>
        {/* biome-ignore lint/a11y/noAutofocus: the menu's primary action. */}
        <button type="button" className={styles.button} onClick={onResume} autoFocus>
          {s.resume}
        </button>
      </div>
    </main>
  );
}
