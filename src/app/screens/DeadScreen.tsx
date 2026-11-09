import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import styles from './Screen.module.css';

type DeadScreenProps = {
  readonly onRetry: () => void;
  readonly onQuit: () => void;
  /** No slow fade (Reduce Motion). */
  readonly reduceMotion: boolean;
};

/**
 * Death (GDD §7.7, P12.7): the frame fades to black, then the choice comes up: try again from
 * the last save (the flow's `retry`), or quit to the title.
 */
export function DeadScreen({ onRetry, onQuit, reduceMotion }: DeadScreenProps): ReactElement {
  const s = en.dead;
  return (
    <main
      className={`${styles.screen} ${styles.dead}`}
      data-testid="dead-screen"
      data-motion={reduceMotion ? 'reduced' : 'full'}
    >
      <div className={`${styles.panel} ${styles.deadPanel}`}>
        <h1 className={styles.title}>
          <span lang="hi">{s.title.hi}</span> · {s.title.en}
        </h1>
        {/* biome-ignore lint/a11y/noAutofocus: the death screen's primary action. */}
        <button type="button" className={styles.button} onClick={onRetry} autoFocus>
          <span lang="hi-Latn">{s.retry.hi}</span> · {s.retry.en}
        </button>{' '}
        <button type="button" className={styles.button} onClick={onQuit}>
          {s.quit}
        </button>
        <p className={styles.hint}>{s.retryHint}</p>
      </div>
    </main>
  );
}
