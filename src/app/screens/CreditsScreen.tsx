import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import styles from './Screen.module.css';

export type CreditsScreenProps = {
  /** Back to the title (also when the credits finish rolling). */
  readonly onDone: () => void;
};

/** The credits (placeholder until P12.5). */
export function CreditsScreen({ onDone }: CreditsScreenProps): ReactElement {
  const s = en.title;
  return (
    <main className={styles.screen} data-testid="credits-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.credits.title}</h1>
        {/* biome-ignore lint/a11y/noAutofocus: the only action on the placeholder. */}
        <button type="button" className={styles.button} onClick={onDone} autoFocus>
          {s.back}
        </button>
      </div>
    </main>
  );
}
