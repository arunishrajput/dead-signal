import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import type { SaveSummary } from '@engine/save/manager';
import type { ReactElement, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import '../menu/menu-fonts.css';
import type { MenuNav } from '../menu/use-menu-pad';
import { useMenuPad } from '../menu/use-menu-pad';
import styles from './SlotList.module.css';
import type { SlotRow } from './slot-list';
import { savedAtLabel, slotRows } from './slot-list';

export type SlotListProps = {
  readonly mode: 'load' | 'save';
  /** From saves.list(). Load: every slot with a save, the autosave included, newest first.
   *  Save: the three manual slots in order, empty ones included ("Empty"); never the autosave. */
  readonly slots: readonly SaveSummary[];
  readonly onChoose: (slot: SaveSlotId) => void;
  readonly onBack: () => void;
  readonly reduceMotion: boolean;
  /** A meta scare (P14.3): the first slot's name flickers to this a few times as the list opens. */
  readonly flicker?: string | null;
};

/** The flicker: on, off, … (ms), starting a moment after the list opens. */
const FLICKER_MS = [700, 160, 420, 120, 900, 220] as const;

const S = en.title.slots;

/**
 * The save slots as cards (P12.5: the title's Load; P12.4's shrine picks a slot to save to with
 * `mode="save"`): each with the moment's picture, the chapter, the game time and place, and when
 * it was saved. ↑/↓ (and a pad's d-pad or stick) move between cards, Enter / a click / pad A
 * chooses, Esc / Back / pad B goes back. The cards are a list of buttons with roving focus.
 */
export function SlotList({
  mode,
  slots,
  onChoose,
  onBack,
  reduceMotion,
  flicker = null,
}: SlotListProps): ReactElement {
  const rows = useMemo(() => slotRows(mode, slots), [mode, slots]);
  // The meta scare: the first slot's name shows `flicker` on odd steps of FLICKER_MS.
  const [flickerOn, setFlickerOn] = useState(false);
  useEffect(() => {
    if (flicker === null) return;
    const timers: ReturnType<typeof setTimeout>[] = [];
    let at = 0;
    FLICKER_MS.forEach((ms, i) => {
      at += ms;
      timers.push(setTimeout(() => setFlickerOn(i % 2 === 0), at));
    });
    timers.push(setTimeout(() => setFlickerOn(false), at + 200));
    return () => {
      for (const t of timers) clearTimeout(t);
    };
  }, [flicker]);
  const [active, setActive] = useState(0);
  const current = Math.min(active, Math.max(0, rows.length - 1));
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  const back = useRef<HTMLButtonElement | null>(null);
  const latest = useRef({ current, rows, onChoose, onBack });
  latest.current = { current, rows, onChoose, onBack };
  const titleId = useId();

  const move = useCallback((to: number) => {
    const { rows: list } = latest.current;
    if (list.length === 0) return;
    const next = Math.min(list.length - 1, Math.max(0, to));
    latest.current.current = next;
    setActive(next);
    buttons.current[next]?.focus({ preventScroll: false });
  }, []);

  // The newest card (or Back, when there are none) takes focus as the list opens.
  useEffect(() => {
    if (latest.current.rows.length > 0) buttons.current[0]?.focus();
    else back.current?.focus();
  }, []);

  // Esc goes back from anywhere; arrows find the cards again after a click elsewhere.
  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        latest.current.onBack();
        return;
      }
      const active = document.activeElement;
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (!active || active === document.body)) {
        e.preventDefault();
        move(latest.current.current);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  useMenuPad(
    useCallback(
      (nav: MenuNav) => {
        const { current: at, rows: list } = latest.current;
        if (nav === 'back') latest.current.onBack();
        else if (nav === 'confirm') {
          const row = list[at];
          if (row) latest.current.onChoose(row.slot);
        } else if (nav === 'up' || nav === 'left') move(at - 1);
        else move(at + 1);
      },
      [move],
    ),
  );

  const onListKey = (e: ReactKeyboardEvent<HTMLUListElement>): void => {
    const at = latest.current.current;
    const to =
      e.key === 'ArrowDown'
        ? at + 1
        : e.key === 'ArrowUp'
          ? at - 1
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? rows.length - 1
              : null;
    if (to === null) return;
    e.preventDefault();
    e.stopPropagation();
    move(to);
  };

  const className = [styles.panel, reduceMotion ? styles.still : ''].filter(Boolean).join(' ');
  return (
    <section
      className={className}
      aria-labelledby={titleId}
      data-testid="slot-list"
      data-mode={mode}
    >
      <h2 id={titleId} className={styles.heading}>
        {mode === 'load' ? S.loadTitle : S.saveTitle}
      </h2>
      {rows.length === 0 ? (
        <p className={styles.none}>{S.none}</p>
      ) : (
        <ul className={styles.rows} onKeyDown={onListKey}>
          {rows.map((row, i) => (
            <li key={row.slot} className={styles.row} style={{ animationDelay: `${i * 60}ms` }}>
              <button
                type="button"
                ref={(el) => {
                  buttons.current[i] = el;
                }}
                className={styles[row.state]}
                tabIndex={i === current ? 0 : -1}
                data-slot={row.slot}
                onFocus={() => {
                  latest.current.current = i;
                  setActive(i);
                }}
                onClick={() => onChoose(row.slot)}
              >
                <Picture row={row} />
                <span className={styles.text}>
                  <span className={styles.slot}>
                    {flickerOn && flicker !== null && i === 0 ? flicker : row.slotLabel}
                  </span>
                  <span className={styles.chapter}>{row.title}</span>
                  {(row.time || row.place) && (
                    <span className={styles.when}>
                      {[row.time, row.place].filter(Boolean).join(' · ')}
                    </span>
                  )}
                  {row.savedAt !== null && (
                    <span className={styles.saved}>{savedAtLabel(row.savedAt)}</span>
                  )}
                  {row.note && <span className={styles.note}>{row.note}</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className={styles.foot}>
        <span className={styles.hint} aria-hidden="true">
          {mode === 'load' ? S.hint : S.hintSave}
        </span>
        <button type="button" ref={back} className={styles.back} onClick={onBack}>
          {en.title.back}
        </button>
      </div>
    </section>
  );
}

function Picture({ row }: { readonly row: SlotRow }): ReactElement {
  return (
    <span className={styles.picture}>
      {row.thumbnail ? (
        // The card's text says what the picture shows; the picture adds nothing for a reader.
        <img src={row.thumbnail} alt="" width={256} height={144} />
      ) : (
        <span className={styles.placeholder} aria-hidden="true" />
      )}
    </span>
  );
}
