import { en } from '@content/strings/en';
import type { ReactElement } from 'react';
import styles from './Screen.module.css';

export function DeviceLostScreen(): ReactElement {
  const s = en.deviceLost;
  return (
    <main className={styles.screen} data-testid="device-lost-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.title}</h1>
        <p>{s.body}</p>
        <button type="button" className={styles.button} onClick={() => window.location.reload()}>
          {s.reload}
        </button>
      </div>
    </main>
  );
}
