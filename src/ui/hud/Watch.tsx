import { en } from '@content/strings/en';
import { TIME_TUNING } from '@content/tuning/time';
import type { WatchStore } from '@game/stores/map.store';
import { fill, formatHhmm, handAngles, minuteStep } from '@ui/map/watch-face';
import type { CSSProperties, ReactElement } from 'react';
import { useState } from 'react';
import { useStore } from 'zustand';
import styles from './Watch.module.css';

export type WatchProps = { readonly watch: WatchStore };

/** The dial's centre in the 220 × 300 drawing. */
const CX = 110;
const CY = 150;
/** One sweep of the seconds hand: a game minute in real seconds (1 game hour = 2 real minutes). */
const SWEEP_S = 60 / TIME_TUNING.timeScale;
const MINUTE_TICKS = Array.from({ length: 60 }, (_, i) => i);
const NUMERALS = [
  { n: 12, deg: 0 },
  { n: 3, deg: 90 },
  { n: 6, deg: 180 },
  { n: 9, deg: 270 },
];
/** Faded patina on the dial: [x, y, r, opacity] around the centre. */
const PATINA = [
  [-30, -38, 9, 0.12],
  [34, 22, 12, 0.1],
  [-18, 40, 7, 0.14],
  [44, -26, 5, 0.12],
] as const;

const polar = (deg: number, r: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r];
};

/**
 * The wristwatch raised with T (P11.8, GDD §11): an old hand-wound steel watch on a worn leather
 * strap, lower right, with the game's time. The hour and minute hands step with the store's
 * minute (counted on round the dial, so they never spin back at midnight); the seconds hand sweeps
 * a game minute by CSS, restarted on each minute so it crosses 12 as the minute hand steps. At the
 * 23:55 broadcast hold the seconds hand stands at 12 and only twitches, and the crystal mists over.
 * Reduced motion: no sweep, no twitch, no raise.
 */
export function Watch({ watch }: WatchProps): ReactElement | null {
  const view = useStore(watch);
  // The minutes run on the dial since mount (React's "state from the previous render" pattern).
  const [dial, setDial] = useState(() => ({ minute: view.minuteOfDay, turns: view.minuteOfDay }));
  if (dial.minute !== view.minuteOfDay) {
    setDial({
      minute: view.minuteOfDay,
      turns: dial.turns + minuteStep(dial.minute, view.minuteOfDay),
    });
  }
  if (!view.raised) return null;
  const { hourDeg, minuteDeg } = handAngles(dial.turns);
  const time = formatHhmm(view.minuteOfDay);
  const label = fill(view.held ? en.map.watch.labelHeld : en.map.watch.label, { time });
  const sweep = { '--sweep': `${SWEEP_S}s` } as CSSProperties;
  return (
    <div
      className={styles.watch}
      role="img"
      aria-label={label}
      data-testid="watch"
      data-held={view.held}
    >
      <svg viewBox="0 0 220 300" className={styles.face} aria-hidden="true">
        <defs>
          <linearGradient id="watch-strap" x1="0" x2="1" y1="0" y2="0">
            <stop offset="0" stopColor="#2b1a10" />
            <stop offset="0.18" stopColor="#4d3020" />
            <stop offset="0.82" stopColor="#4a2e1d" />
            <stop offset="1" stopColor="#24150c" />
          </linearGradient>
          <linearGradient id="watch-strap-fade" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" stopColor="#fff" stopOpacity="0" />
            <stop offset="0.12" stopColor="#fff" stopOpacity="1" />
            <stop offset="0.88" stopColor="#fff" stopOpacity="1" />
            <stop offset="1" stopColor="#fff" stopOpacity="0" />
          </linearGradient>
          <mask id="watch-strap-mask">
            <rect x="0" y="0" width="220" height="300" fill="url(#watch-strap-fade)" />
          </mask>
          <radialGradient id="watch-case" cx="0.38" cy="0.32" r="0.75">
            <stop offset="0" stopColor="#e4e3dc" />
            <stop offset="0.45" stopColor="#a7a6a0" />
            <stop offset="0.8" stopColor="#6e6d68" />
            <stop offset="1" stopColor="#45443f" />
          </radialGradient>
          <radialGradient id="watch-dial" cx="0.5" cy="0.45" r="0.6">
            <stop offset="0" stopColor="#ece2c6" />
            <stop offset="0.75" stopColor="#ddcfa9" />
            <stop offset="1" stopColor="#c2b088" />
          </radialGradient>
          <radialGradient id="watch-mist" cx="0.5" cy="0.6" r="0.6">
            <stop offset="0" stopColor="#f4f6f7" stopOpacity="0.32" />
            <stop offset="1" stopColor="#f4f6f7" stopOpacity="0.12" />
          </radialGradient>
        </defs>

        {/* The strap round the wrist, fading where it turns away. */}
        <g mask="url(#watch-strap-mask)">
          <rect x="72" y="0" width="76" height="300" rx="6" fill="url(#watch-strap)" />
          <line x1="78" x2="78" y1="0" y2="300" className={styles.stitch} />
          <line x1="142" x2="142" y1="0" y2="300" className={styles.stitch} />
          <line x1="72" x2="148" y1="38" y2="40" className={styles.crease} />
          <line x1="72" x2="148" y1="262" y2="259" className={styles.crease} />
          <ellipse cx="110" cy="272" rx="3.4" ry="2.6" className={styles.hole} />
          <ellipse cx="110" cy="288" rx="3.4" ry="2.6" className={styles.hole} />
        </g>

        <g transform={`translate(${CX} ${CY})`}>
          {/* Lugs and crown. */}
          <rect x="-34" y="-86" width="68" height="16" rx="3" className={styles.lug} />
          <rect x="-34" y="70" width="68" height="16" rx="3" className={styles.lug} />
          <rect x="74" y="-9" width="11" height="18" rx="2.5" className={styles.crown} />
          <line x1="77" x2="77" y1="-7" y2="7" className={styles.knurl} />
          <line x1="80" x2="80" y1="-7" y2="7" className={styles.knurl} />
          <line x1="83" x2="83" y1="-7" y2="7" className={styles.knurl} />
          {/* The case: worn steel, scuffed. */}
          <circle r="78" fill="url(#watch-case)" className={styles.case} />
          <path d="M -52 -50 l 9 -5 M 58 36 l -6 8 M -40 60 l 8 3" className={styles.scuff} />
          {/* The dial. */}
          <circle r="66" fill="url(#watch-dial)" className={styles.dial} />
          {PATINA.map(([x, y, r, o]) => (
            <circle key={`${x},${y}`} cx={x} cy={y} r={r} className={styles.patina} opacity={o} />
          ))}
          {MINUTE_TICKS.map((i) => {
            const hour = i % 5 === 0;
            if (hour && i % 15 === 0) return null;
            const [x1, y1] = polar(i * 6, 62);
            const [x2, y2] = polar(i * 6, hour ? 51 : 58);
            return (
              <line
                key={i}
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                className={hour ? styles.hourTick : styles.minuteTick}
              />
            );
          })}
          {NUMERALS.map(({ n, deg }) => {
            const [x, y] = polar(deg, 49);
            return (
              <text key={n} x={x} y={y} className={styles.numeral}>
                {n}
              </text>
            );
          })}
          <text x="0" y="22" className={styles.dialText}>
            {en.map.watch.dial}
          </text>
          <text x="0" y="31" className={styles.dialSub}>
            {en.map.watch.dialSub}
          </text>
          {/* Hands, pivoting at the dial's centre. */}
          <g className={styles.hand} style={{ transform: `rotate(${hourDeg}deg)` }}>
            <path d="M -3.2 8 L -3.6 -22 L 0 -34 L 3.6 -22 L 3.2 8 Z" className={styles.handBody} />
            <path d="M -1.3 -6 L -1.4 -22 L 0 -28 L 1.4 -22 L 1.3 -6 Z" className={styles.lume} />
          </g>
          <g className={styles.hand} style={{ transform: `rotate(${minuteDeg}deg)` }}>
            <path
              d="M -2.4 10 L -2.8 -40 L 0 -55 L 2.8 -40 L 2.4 10 Z"
              className={styles.handBody}
            />
            <path d="M -1 -8 L -1.1 -40 L 0 -48 L 1.1 -40 L 1 -8 Z" className={styles.lume} />
          </g>
          {/* Keyed on the minute: each restart puts it at 12 as the minute hand steps. */}
          <g
            key={view.held ? 'held' : dial.turns}
            className={view.held ? styles.stuck : styles.sweep}
            style={sweep}
            data-testid="watch-seconds"
          >
            <line x1="0" y1="14" x2="0" y2="-60" className={styles.seconds} />
            <circle r="3" className={styles.secondsHub} />
          </g>
          <circle r="1.6" className={styles.pin} />
          {/* The crystal: an old acrylic dome, scratched; misted over at the hold. */}
          <circle r="67" fill="url(#watch-mist)" className={styles.mist} />
          <path d="M -50 -34 A 60 60 0 0 1 -18 -60" className={styles.glare} />
          <path d="M 22 -48 l 18 26 M -30 30 l 12 -4" className={styles.scratch} />
        </g>
      </svg>
    </div>
  );
}
