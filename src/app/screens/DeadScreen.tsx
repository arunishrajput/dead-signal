import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import type { SaveManager, SaveSummary } from '@engine/save/manager';
import { SlotList } from '@ui/saves/SlotList';
import '@ui/menu/menu-fonts.css';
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
      <div className={styles.deadPanel}>
        <h1 className={styles.deadTitle}>
          <span lang="hi" className={styles.deadWord}>
            {s.title.hi}
          </span>
          <span className={styles.deadSub}>{s.title.en}</span>
        </h1>
        <div className={styles.deadChoices}>
          {/* biome-ignore lint/a11y/noAutofocus: the death screen's primary action. */}
          <button type="button" className={styles.deadChoice} onClick={onRetry} autoFocus>
            <Label hi={s.retry.hi} en={s.retry.en} />
          </button>
          <button type="button" className={styles.deadChoice} onClick={openLoad}>
            <Label hi={s.load.hi} en={s.load.en} />
          </button>
          <button type="button" className={styles.deadChoice} onClick={onQuit}>
            <Label hi={s.quit.hi} en={s.quit.en} />
          </button>
        </div>
        <p className={styles.deadHint}>{s.retryHint}</p>
      </div>
    </main>
  );
}

/** A choice as the title's dial prints one: Devanagari over small English capitals. */
function Label({ hi, en }: { readonly hi: string; readonly en: string }): ReactElement {
  return (
    <>
      <span lang="hi" className={styles.deadHi}>
        {hi}
      </span>{' '}
      <span className={styles.deadEn}>{en}</span>
    </>
  );
}
