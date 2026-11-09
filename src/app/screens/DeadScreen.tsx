import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import type { SaveManager, SaveSummary } from '@engine/save/manager';
import { SlotList } from '@ui/saves/SlotList';
import type { ReactElement } from 'react';
import { useCallback, useState } from 'react';
import styles from './Screen.module.css';

type DeadScreenProps = {
  readonly onRetry: () => void;
  readonly onLoad: (slot: SaveSlotId) => void;
  readonly onQuit: () => void;
  /** The slot list (`list()` after `idle()`). */
  readonly saves: SaveManager;
  /** No slow fade (Reduce Motion). */
  readonly reduceMotion: boolean;
};

/**
 * Death (GDD §7.7, P12.7): the frame fades to black, then the choice comes up: try again from
 * the last save (the flow's `retry`), load another save, or quit to the title.
 */
export function DeadScreen({
  onRetry,
  onLoad,
  onQuit,
  saves,
  reduceMotion,
}: DeadScreenProps): ReactElement {
  const s = en.dead;
  const [slots, setSlots] = useState<readonly SaveSummary[] | null>(null);
  const openLoad = useCallback(() => {
    void saves
      .idle()
      .then(() => saves.list())
      .then(setSlots);
  }, [saves]);

  if (slots) {
    return (
      <main
        className={`${styles.screen} ${styles.dead}`}
        data-testid="dead-screen"
        data-motion="reduced"
      >
        <SlotList
          mode="load"
          slots={slots}
          onChoose={onLoad}
          onBack={() => setSlots(null)}
          reduceMotion={reduceMotion}
        />
      </main>
    );
  }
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
        <button type="button" className={styles.button} onClick={openLoad}>
          {s.load}
        </button>{' '}
        <button type="button" className={styles.button} onClick={onQuit}>
          {s.quit}
        </button>
        <p className={styles.hint}>{s.retryHint}</p>
      </div>
    </main>
  );
}
