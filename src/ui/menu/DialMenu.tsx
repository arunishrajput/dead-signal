import { en } from '@content/strings/en';
import { INPUT_TUNING } from '@content/tuning/input';
import type {
  CSSProperties,
  ReactElement,
  KeyboardEvent as ReactKeyboardEvent,
  PointerEvent as ReactPointerEvent,
  WheelEvent as ReactWheelEvent,
} from 'react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import styles from './DialMenu.module.css';
import type { Accumulator } from './dial';
import {
  angleBetween,
  glideMs,
  initialStation,
  KNOB_DRAG_RAD_PER_STATION,
  knobDeg,
  nearestStation,
  needleFraction,
  stationFractions,
  stepStation,
  takeSteps,
  wheelPx,
} from './dial';
import './menu-fonts.css';
import type { MenuNav } from './use-menu-pad';
import { useMenuPad } from './use-menu-pad';

export type DialStation = {
  readonly id: string;
  readonly label: { readonly hi: string; readonly en: string };
  readonly disabled?: boolean;
  /** Why it's disabled, read to screen readers and shown on the dial ("No saves yet"). */
  readonly note?: string;
};

export type DialMenuProps = {
  readonly stations: readonly DialStation[];
  readonly onSelect: (id: string) => void;
  /** Esc / pad B; omit where there's nothing to go back to (the title). */
  readonly onBack?: () => void;
  readonly initial?: string;
  readonly reduceMotion: boolean;
  /** For the pause menu's static look; the title draws it on its radio. */
  readonly variant?: 'title' | 'pause';
  /**
   * A meta scare (P14.3): a frequency in kHz the needle drifts to by itself a moment after the
   * dial appears, slowly; any tuning takes it back.
   */
  readonly drift?: number | null;
  /** Called as the needle moves between stations (the title's tuning static). */
  readonly onTune?: (from: string | null, to: string) => void;
};

type Tuned = { readonly index: number; readonly glideMs: number };

/** The MW scale's numerals in tens of kHz (550–1600), placed as a tuning capacitor spreads them. */
const NUMERALS = [60, 70, 80, 100, 120, 140, 160] as const;
const MINOR_TICKS = Array.from({ length: (160 - 55) / 5 + 1 }, (_, i) => 55 + i * 5);
const SCALE_LOW = Math.log(53);
const SCALE_SPAN = Math.log(162) - SCALE_LOW;
/** The printed scale runs inside the glass's ends (the band name sits at the left). */
const SCALE_FROM = 0.05;
const SCALE_TO = 0.965;
/** Where a frequency (tens of kHz) sits on the scale: logarithmic, crowded toward the top. */
const scaleAt = (tens: number): number =>
  SCALE_FROM + ((Math.log(tens) - SCALE_LOW) / SCALE_SPAN) * (SCALE_TO - SCALE_FROM);

/** The meta scare's drift: it starts this long after the dial appears and takes this long. */
const DRIFT_AFTER_MS = 1500;
const DRIFT_GLIDE_MS = 5000;

const STEP_KEYS: Readonly<Record<string, number>> = {
  ArrowLeft: -1,
  ArrowUp: -1,
  ArrowRight: 1,
  ArrowDown: 1,
};

const percent = (fraction: number): string => `${(fraction * 100).toFixed(3)}%`;

/**
 * The radio dial as a menu (GDD §11; P12.5, reused by the pause menu in P12.7): the stations are
 * printed on a lit scale, a red needle glides to the one tuned, and the knob turns with it. Tune
 * with ←/→ (and ↑/↓, Home/End), the mouse wheel over the dial, dragging the knob, a click on the
 * scale, or a pad's d-pad and left stick; Enter / Space / a click / pad A chooses the tuned
 * station; Esc / pad B goes back. Each station is a real button whose name holds its English
 * label; the dial is a toolbar with roving focus, so Tab enters and leaves it in one step.
 */
export function DialMenu({
  stations,
  onSelect,
  onBack,
  initial,
  reduceMotion,
  variant = 'title',
  onTune,
  drift = null,
}: DialMenuProps): ReactElement {
  const count = stations.length;
  const [tuned, setTuned] = useState<Tuned>(() => ({
    index: initialStation(stations, initial),
    glideMs: 0,
  }));
  const index = Math.min(tuned.index, Math.max(0, count - 1));
  const root = useRef<HTMLDivElement | null>(null);
  const face = useRef<HTMLDivElement | null>(null);
  const knob = useRef<HTMLDivElement | null>(null);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  // The latest values for handlers that outlive a render (the pad, window keys).
  const latest = useRef({ index, stations, onSelect, onBack, onTune });
  latest.current = { index, stations, onSelect, onBack, onTune };
  const wheel = useRef<Accumulator>({ value: 0 });
  const drag = useRef<{ pointer: number; angle: number; acc: Accumulator } | null>(null);
  const hintId = useId();
  const noteId = useId();
  // The meta scare's drift: on its own after a moment, cancelled by any tuning.
  const [drifting, setDrifting] = useState(false);
  useEffect(() => {
    if (drift === null) return;
    const timer = setTimeout(() => setDrifting(true), DRIFT_AFTER_MS);
    return () => clearTimeout(timer);
  }, [drift]);

  /** Moves the needle to station `next`; `focus` takes keyboard focus there too. */
  const tune = useCallback((next: number, focus: boolean) => {
    const { index: from, stations: list, onTune: tuneCb } = latest.current;
    const to = Math.min(list.length - 1, Math.max(0, next));
    setDrifting(false);
    if (to !== from) {
      latest.current.index = to;
      setTuned({ index: to, glideMs: glideMs(from, to) });
      const station = list[to];
      if (station) tuneCb?.(list[from]?.id ?? null, station.id);
    }
    if (focus) buttons.current[to]?.focus({ preventScroll: true });
  }, []);

  const step = useCallback(
    (delta: number) => {
      const { index: from, stations: list } = latest.current;
      tune(stepStation(from, delta, list.length, 'stop'), true);
    },
    [tune],
  );

  /** Chooses station `i`: tunes there, then acts unless it is disabled. */
  const choose = useCallback(
    (i: number) => {
      tune(i, true);
      const station = latest.current.stations[i];
      if (station && !station.disabled) latest.current.onSelect(station.id);
    },
    [tune],
  );

  /** Keys that tune or go back; true when the key was the dial's. */
  const onKey = useCallback(
    (key: string): boolean => {
      const delta = STEP_KEYS[key];
      if (delta !== undefined) {
        step(delta);
        return true;
      }
      if (key === 'Home' || key === 'End') {
        tune(key === 'Home' ? 0 : latest.current.stations.length - 1, true);
        return true;
      }
      if (key === 'Escape' && latest.current.onBack) {
        latest.current.onBack();
        return true;
      }
      return false;
    },
    [step, tune],
  );

  // The tuned station takes focus when the dial appears, so the keyboard works at once.
  useEffect(() => {
    buttons.current[latest.current.index]?.focus({ preventScroll: true });
  }, []);

  // Keys pressed while nothing has focus (after a click on the scene) still reach the dial.
  useEffect(() => {
    const onWindowKey = (e: KeyboardEvent): void => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      const active = document.activeElement;
      if (active && active !== document.body) return;
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        choose(latest.current.index);
        return;
      }
      if (onKey(e.key)) e.preventDefault();
    };
    window.addEventListener('keydown', onWindowKey);
    return () => window.removeEventListener('keydown', onWindowKey);
  }, [onKey, choose]);

  useMenuPad(
    useCallback(
      (nav: MenuNav) => {
        if (nav === 'confirm') choose(latest.current.index);
        else if (nav === 'back') latest.current.onBack?.();
        else step(nav === 'left' || nav === 'up' ? -1 : 1);
      },
      [choose, step],
    ),
  );

  const onToolbarKey = (e: ReactKeyboardEvent<HTMLDivElement>): void => {
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (onKey(e.key)) {
      e.preventDefault();
      e.stopPropagation();
    }
  };

  const onWheel = (e: ReactWheelEvent<HTMLDivElement>): void => {
    const delta = Math.abs(e.deltaY) >= Math.abs(e.deltaX) ? e.deltaY : e.deltaX;
    const steps = takeSteps(wheel.current, wheelPx(delta, e.deltaMode), INPUT_TUNING.wheelNotchPx);
    if (steps !== 0) step(steps);
  };

  // A press on the scale tunes to the station nearest it (a press on a label then chooses it).
  const onFacePointer = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const rect = face.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || e.button !== 0) return;
    tune(
      nearestStation((e.clientX - rect.left) / rect.width, latest.current.stations.length),
      false,
    );
  };

  const knobAngle = (e: ReactPointerEvent<HTMLDivElement>): number => {
    const rect = knob.current?.getBoundingClientRect();
    if (!rect) return 0;
    return Math.atan2(
      e.clientY - (rect.top + rect.height / 2),
      e.clientX - (rect.left + rect.width / 2),
    );
  };
  const onKnobDown = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return;
    // Capture keeps the turn going past the knob's edge; a pointer the browser no longer tracks
    // can't be captured (it throws), and the turn still works while it stays over the knob.
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Not capturable: see above.
    }
    drag.current = { pointer: e.pointerId, angle: knobAngle(e), acc: { value: 0 } };
    e.preventDefault();
  };
  // Turning clockwise (screen y down: the angle grows) tunes up the dial.
  const onKnobMove = (e: ReactPointerEvent<HTMLDivElement>): void => {
    const d = drag.current;
    if (!d || d.pointer !== e.pointerId) return;
    const angle = knobAngle(e);
    const steps = takeSteps(d.acc, angleBetween(d.angle, angle), KNOB_DRAG_RAD_PER_STATION);
    d.angle = angle;
    if (steps !== 0) step(steps);
  };
  const onKnobUp = (e: ReactPointerEvent<HTMLDivElement>): void => {
    if (drag.current?.pointer === e.pointerId) drag.current = null;
  };

  const fractions = stationFractions(count);
  const vars = {
    '--needle': (drifting && drift !== null
      ? scaleAt(drift / 10)
      : needleFraction(index, count)
    ).toFixed(4),
    '--knob': `${knobDeg(index, count)}deg`,
    '--glide': reduceMotion ? '0ms' : `${drifting ? DRIFT_GLIDE_MS : tuned.glideMs}ms`,
  } as CSSProperties;
  const className = [styles.dial, styles[variant], reduceMotion ? styles.still : '']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className} style={vars} ref={root} onWheel={onWheel} data-testid="dial-menu">
      <div className={styles.face} ref={face} onPointerDown={onFacePointer}>
        <div className={styles.backlight} aria-hidden="true" />
        {/* The lamp's hot spot travels with the needle, behind the print. */}
        <div className={styles.track} aria-hidden="true">
          <div className={styles.glow} />
        </div>
        <div className={styles.numerals} aria-hidden="true">
          <span className={styles.band}>{en.title.dial.band}</span>
          {NUMERALS.map((n) => (
            <span key={n} className={styles.numeral} style={{ left: percent(scaleAt(n)) }}>
              {n}
            </span>
          ))}
        </div>
        <svg
          className={styles.ticks}
          aria-hidden="true"
          preserveAspectRatio="none"
          viewBox="0 0 1000 20"
        >
          {MINOR_TICKS.map((n) => {
            const x = scaleAt(n) * 1000;
            const major = n === 55 || (NUMERALS as readonly number[]).includes(n);
            return (
              <line key={n} x1={x} x2={x} y1={major ? 4 : 11} y2={20} className={styles.tick} />
            );
          })}
          {fractions.map((f, i) => (
            <rect
              key={stations[i]?.id ?? i}
              x={f * 1000 - 3}
              y={0}
              width={6}
              height={20}
              className={i === index ? styles.markTuned : styles.mark}
            />
          ))}
        </svg>
        <div
          role="toolbar"
          aria-label={en.title.dial.label}
          aria-describedby={hintId}
          aria-orientation="horizontal"
          className={styles.stations}
          onKeyDown={onToolbarKey}
        >
          {stations.map((s, i) => {
            const isTuned = i === index;
            return (
              <div
                key={s.id}
                className={styles.station}
                style={{ left: percent(fractions[i] ?? 0.5) }}
              >
                <button
                  type="button"
                  ref={(el) => {
                    buttons.current[i] = el;
                  }}
                  className={isTuned ? styles.tuned : styles.label}
                  tabIndex={isTuned ? 0 : -1}
                  aria-current={isTuned ? 'true' : undefined}
                  aria-disabled={s.disabled ? true : undefined}
                  aria-describedby={s.note ? `${noteId}-${i}` : undefined}
                  data-station={s.id}
                  onClick={() => choose(i)}
                >
                  <span className={styles.hi} lang="hi">
                    {s.label.hi}
                  </span>
                  <span className={styles.en}>{s.label.en}</span>
                </button>
                {s.note && (
                  <span id={`${noteId}-${i}`} className={styles.note}>
                    {s.note}
                  </span>
                )}
              </div>
            );
          })}
        </div>
        {/* The needle rides in front of the print, as on a set. */}
        <div className={styles.track} aria-hidden="true">
          <div className={styles.needle} />
        </div>
        <div className={styles.glass} aria-hidden="true" />
        <span id={hintId} className={styles.hint}>
          {en.title.dial.hint}
        </span>
      </div>
      <div className={styles.controls}>
        <div className={styles.eye} aria-hidden="true">
          <div key={index} className={styles.eyeShadow} />
        </div>
        <div
          className={styles.knob}
          ref={knob}
          aria-hidden="true"
          onPointerDown={onKnobDown}
          onPointerMove={onKnobMove}
          onPointerUp={onKnobUp}
          onPointerCancel={onKnobUp}
        >
          <div className={styles.knobCap} />
        </div>
      </div>
    </div>
  );
}
