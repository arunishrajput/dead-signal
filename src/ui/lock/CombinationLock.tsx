import { en } from '@content/strings/en';
import type { NavDir } from '@game/stores/overlay.store';
import { applyOverlayAction, closeOverlay } from '@game/stores/overlay.store';
import type { PlayStores } from '@game/stores/play-stores';
import type { SettingsStore } from '@game/stores/settings.store';
import type { ReactElement, WheelEvent } from 'react';
import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useStore } from 'zustand';
import styles from './CombinationLock.module.css';
import type { Wheels } from './lock-model';
import { initialWheels, numeral, select, turn } from './lock-model';

/** How long the open lock stays before the overlay closes, ms. */
const OPEN_MS = 900;
const T = en.lock;

/**
 * A combination lock (P17.1, GDD §4 Night 3: the prayer room's): shown while the `lock` overlay is
 * open (the world paused). Its wheels turn with the arrows (← → the wheel, ↑ ↓ its digit), the
 * mouse (the buttons, a wheel's scroll) or a pad's d-pad; every turn goes to `play.ports.locks`,
 * and when the wheels read the code it springs open and the overlay closes.
 */
export function CombinationLock(props: {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
}): ReactElement | null {
  const lock = useStore(props.play.overlay, (s) =>
    s.open?.id === 'lock' ? (s.open.subject ?? null) : null,
  );
  const info = lock ? props.play.ports.locks?.describe(lock) : null;
  if (!lock || !info) return null;
  return (
    <LockPanel key={lock} {...props} lock={lock} wheels={info.wheels} numerals={info.numerals} />
  );
}

function LockPanel({
  play,
  settings,
  lock,
  wheels: count,
  numerals,
}: {
  readonly play: PlayStores;
  readonly settings: SettingsStore;
  readonly lock: string;
  readonly wheels: number;
  readonly numerals: string;
}): ReactElement {
  const reduceMotion = useStore(settings, (s) => s.accessibility.reduceMotion);
  const [wheels, setWheels] = useState<Wheels>(() => initialWheels(count));
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement | null>(null);

  const apply = (next: Wheels): void => {
    if (open) return;
    setWheels(next);
    if (next.digits !== wheels.digits && play.ports.locks?.set(lock, next.digits)) setOpen(true);
  };
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => closeOverlay(play.overlay), OPEN_MS);
    return () => clearTimeout(timer);
  }, [open, play]);
  useEffect(() => {
    root.current?.focus();
  }, []);

  const onKey = useEffectEvent((event: KeyboardEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'ArrowLeft') apply(select(wheels, -1));
    else if (event.key === 'ArrowRight') apply(select(wheels, 1));
    else if (event.key === 'ArrowUp') apply(turn(wheels, 1));
    else if (event.key === 'ArrowDown') apply(turn(wheels, -1));
    else return;
    // Taken here: neither the game's input nor the pause controls hear it.
    event.preventDefault();
    event.stopPropagation();
  });
  const onNav = useEffectEvent((dir: NavDir) => {
    if (dir === 'left') apply(select(wheels, -1));
    else if (dir === 'right') apply(select(wheels, 1));
    else if (dir === 'up') apply(turn(wheels, 1));
    else if (dir === 'down') apply(turn(wheels, -1));
    else if (dir === 'back') applyOverlayAction(play.overlay, 'escape');
  });
  useEffect(() => {
    // Capture, on the window: before the pause controls and the game's input.
    const handler = (event: KeyboardEvent): void => onKey(event);
    window.addEventListener('keydown', handler, true);
    const unsubscribe = play.overlay.subscribe((next, prev) => {
      if (next.nav.seq !== prev.nav.seq && next.nav.dir) onNav(next.nav.dir);
    });
    return () => {
      window.removeEventListener('keydown', handler, true);
      unsubscribe();
    };
  }, [play]);

  const scroll = (i: number) => (event: WheelEvent) => {
    if (event.deltaY !== 0) apply(turn(wheels, event.deltaY < 0 ? 1 : -1, i));
  };

  return (
    <div
      ref={root}
      className={styles.root}
      role="dialog"
      aria-modal="true"
      aria-label={T.label}
      tabIndex={-1}
      data-testid="combination-lock"
      data-open={open ? 'true' : 'false'}
      data-motion={reduceMotion ? 'reduced' : 'full'}
    >
      <div className={styles.lock}>
        <div className={styles.shackle} aria-hidden="true" />
        <div className={styles.body}>
          <div className={styles.wheels}>
            {wheels.digits.map((digit, i) => (
              <div
                // biome-ignore lint/suspicious/noArrayIndexKey: wheels are fixed slots.
                key={i}
                className={styles.wheel}
                data-held={i === wheels.at ? 'true' : 'false'}
                onWheel={scroll(i)}
              >
                <button
                  type="button"
                  className={styles.step}
                  aria-label={T.up}
                  tabIndex={-1}
                  onClick={() => apply(turn(wheels, 1, i))}
                >
                  ▲
                </button>
                <span className={styles.near} aria-hidden="true">
                  {numeral((digit + 1) % 10, numerals)}
                </span>
                <output className={styles.digit} aria-label={T.wheel.replace('{n}', String(i + 1))}>
                  {numeral(digit, numerals)}
                </output>
                <span className={styles.near} aria-hidden="true">
                  {numeral((digit + 9) % 10, numerals)}
                </span>
                <button
                  type="button"
                  className={styles.step}
                  aria-label={T.down}
                  tabIndex={-1}
                  onClick={() => apply(turn(wheels, -1, i))}
                >
                  ▼
                </button>
              </div>
            ))}
          </div>
        </div>
        <p className={styles.status} role="status" aria-live="polite">
          {open ? T.opened : ''}
        </p>
      </div>
      <p className={styles.keys}>{T.keys}</p>
    </div>
  );
}
