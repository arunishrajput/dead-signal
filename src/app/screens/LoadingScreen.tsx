import { en } from '@content/strings/en';
import type { LoadStep } from '@game/loading';
import { loadProgress, pendingStep } from '@game/loading';
import type { ReactElement } from 'react';
import { useState } from 'react';
import styles from './Screen.module.css';

type LoadingScreenProps = {
  readonly done: ReadonlySet<LoadStep>;
  /** Click to begin: needs a user gesture for pointer lock (and, later, audio). */
  readonly onBegin: () => void;
  /** Reduce Motion (the setting or the system's): the bar's sweep becomes a still pulse. */
  readonly reduceMotion?: boolean;
};

/** Loading progress over the warming-up scene with a tip (P12.7), then "click to begin". */
export function LoadingScreen({ done, onBegin, reduceMotion }: LoadingScreenProps): ReactElement {
  const s = en.loading;
  const step = pendingStep(done);
  const progress = loadProgress(done);
  // One tip per load, picked when loading starts.
  const [tip] = useState(() => s.tips[Math.floor(Math.random() * s.tips.length)] ?? '');

  if (step === null) {
    return (
      <main className={styles.screen} data-testid="loading-screen">
        {/* biome-ignore lint/a11y/noAutofocus: the only action; Enter or Space begins too. */}
        <button type="button" className={styles.begin} onClick={onBegin} autoFocus>
          <span>{s.begin}</span>
          <span className={styles.hint}>{s.controls}</span>
        </button>
      </main>
    );
  }
  return (
    <main className={styles.screen} data-testid="loading-screen">
      <div className={styles.panel}>
        <h1 className={styles.title}>{s.title}</h1>
        <div
          className={styles.progress}
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
          aria-valuetext={s.steps[step]}
          data-motion={reduceMotion ? 'reduced' : undefined}
        >
          <div className={styles.progressFill} style={{ transform: `scaleX(${progress})` }} />
        </div>
        <p className={styles.hint}>{s.steps[step]}</p>
        <p className={styles.tip} data-testid="loading-tip">
          {tip}
        </p>
      </div>
    </main>
  );
}
