import { en } from '@content/strings/en';
import { formatEntry, log } from '@engine/core/log';
import type { ReactElement } from 'react';
import { useEffect, useMemo } from 'react';
import type { Fatal } from '../fatal';
import styles from './Screen.module.css';

/** Log lines attached to the fatal screen: enough context for a bug report. */
const LOG_TAIL = 40;

type FatalScreenProps = {
  readonly fatal: Fatal;
};

/** Unrecoverable error: the message, the log tail and a reload button (ARCHITECTURE §19). */
export function FatalScreen({ fatal }: FatalScreenProps): ReactElement {
  const s = en.fatal;
  const details = useMemo(
    () =>
      [
        `${fatal.source}: ${fatal.message}`,
        `version ${__APP_VERSION__} · ${navigator.userAgent}`,
        '',
        ...log.tail(LOG_TAIL).map(formatEntry),
        ...(fatal.stack ? ['', fatal.stack] : []),
      ].join('\n'),
    [fatal],
  );
  // A pointer lock would hide the cursor over the only button on screen.
  useEffect(() => document.exitPointerLock(), []);
  return (
    <main className={styles.screen} role="alert" data-testid="fatal-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.title}</h1>
        <p>{s.body}</p>
        <button
          type="button"
          className={styles.button}
          onClick={() => window.location.reload()}
          // biome-ignore lint/a11y/noAutofocus: the only way forward from a fatal error.
          autoFocus
        >
          {s.reload}
        </button>
        <details className={styles.details} open>
          <summary>{s.details}</summary>
          <pre className={styles.log}>{details}</pre>
        </details>
      </div>
    </main>
  );
}
