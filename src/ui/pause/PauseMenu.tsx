import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import type { SaveManager, SaveSummary } from '@engine/save/manager';
import type { MetaStore } from '@game/stores/meta.store';
import type { ReactElement } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { DialStation } from '../menu/DialMenu';
import { DialMenu } from '../menu/DialMenu';
import { SlotList } from '../saves/SlotList';
import styles from './PauseMenu.module.css';
import { StaticNoise } from './StaticNoise';

/**
 * A Back that arrives this soon after the pause appeared is ignored: some browsers deliver the Esc
 * keydown that released pointer lock (and paused) a moment later (`app/pause-controls.ts`).
 */
const BACK_GUARD_MS = 300;

export type PauseMenuProps = {
  readonly onResume: () => void;
  readonly onSettings: () => void;
  readonly onLoad: (slot: SaveSlotId) => void;
  readonly onQuit: () => void;
  /** The slot list (`list()` after `idle()`). */
  readonly saves: SaveManager;
  readonly reduceMotion: boolean;
  /** The meta scares armed for this pause (P14.3): shown once, then cleared. */
  readonly meta?: MetaStore;
};

type View = 'dial' | 'load' | 'quit';

/**
 * The pause (GDD §11): the screen fills with static and the menu is the radio's dial, unlit:
 * Resume, Settings, Load (the slot list), Quit to title (confirmed). Esc resumes from the dial
 * (the pause controls own it); from Load or the quit question it goes back to the dial.
 */
export function PauseMenu(props: PauseMenuProps): ReactElement {
  const { onResume, onSettings, onLoad, onQuit, saves, reduceMotion, meta } = props;
  // A meta scare armed in play shows in this pause, once (the dial's drift; the slots' flicker).
  const [scare] = useState(() => meta?.getState() ?? null);
  useEffect(() => {
    if (!meta || !scare) return;
    meta.setState({
      dialKhz: null,
      slotText: scare.slotText !== null ? null : meta.getState().slotText,
    });
  }, [meta, scare]);
  const s = en.pause;
  const [view, setView] = useState<View>('dial');
  const [slots, setSlots] = useState<readonly SaveSummary[] | null>(null);
  const shownAt = useRef(performance.now());
  // The quit question opens on its safe answer.
  const stay = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (view === 'quit') stay.current?.focus();
  }, [view]);

  const back = useCallback(() => {
    if (performance.now() - shownAt.current < BACK_GUARD_MS) return;
    onResume();
  }, [onResume]);

  const openLoad = useCallback(() => {
    setView('load');
    void saves
      .idle()
      .then(() => saves.list())
      .then(setSlots);
  }, [saves]);

  // Esc from a sub-view goes back to the dial, before the pause controls (which would resume)
  // see it: the window's capture phase, like the settings menu.
  useEffect(() => {
    if (view === 'dial') return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.code !== 'Escape' && event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) setView('dial');
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [view]);

  const select = useCallback(
    (id: string) => {
      if (id === 'resume') onResume();
      else if (id === 'settings') onSettings();
      else if (id === 'load') openLoad();
      else if (id === 'quit') setView('quit');
    },
    [onResume, onSettings, openLoad],
  );

  const stations: readonly DialStation[] = [
    { id: 'resume', label: s.menu.resume },
    { id: 'settings', label: s.menu.settings },
    { id: 'load', label: s.menu.load },
    { id: 'quit', label: s.menu.quit },
  ];

  return (
    <main
      className={styles.root}
      data-testid="pause-screen"
      data-motion={reduceMotion ? 'reduced' : 'full'}
      aria-label={s.title}
    >
      <StaticNoise still={reduceMotion} />
      {view === 'dial' && (
        <div className={styles.dial}>
          <h1 className={styles.title}>{s.title}</h1>
          <DialMenu
            stations={stations}
            onSelect={select}
            onBack={back}
            initial="resume"
            reduceMotion={reduceMotion}
            variant="pause"
            drift={scare?.dialKhz ?? null}
          />
          <p className={styles.hint}>{s.hint}</p>
        </div>
      )}
      {view === 'load' && slots && (
        <SlotList
          mode="load"
          slots={slots}
          onChoose={onLoad}
          onBack={() => setView('dial')}
          reduceMotion={reduceMotion}
          flicker={scare?.slotText ?? null}
        />
      )}
      {view === 'quit' && (
        <div className={styles.confirm} role="alertdialog" aria-labelledby="pause-quit">
          <p id="pause-quit">{s.quitConfirm}</p>
          <div className={styles.buttons}>
            <button type="button" className={styles.button} onClick={onQuit}>
              {s.quitYes}
            </button>
            <button
              ref={stay}
              type="button"
              className={styles.button}
              onClick={() => setView('dial')}
            >
              {s.quitNo}
            </button>
          </div>
        </div>
      )}
    </main>
  );
}
