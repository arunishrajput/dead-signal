import { en } from '@content/strings/en';
import type { MissingCapability } from '@engine/render/backend';
import type { ReactElement } from 'react';
import styles from './Screen.module.css';

type UnsupportedScreenProps = {
  readonly missing: readonly MissingCapability[];
};

export function UnsupportedScreen({ missing }: UnsupportedScreenProps): ReactElement {
  const s = en.unsupported;
  return (
    <main className={styles.screen} data-testid="unsupported-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.title}</h1>
        <p>{s.body}</p>
        <ul className={styles.list}>
          {missing.map((m) => (
            <li key={m}>{s.missing[m]}</li>
          ))}
        </ul>
        <p className={styles.hint}>{s.hint}</p>
      </div>
    </main>
  );
}
