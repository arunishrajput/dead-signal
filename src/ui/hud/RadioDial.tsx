import { en } from '@content/strings/en';
import { RADIO_ITEM_TUNING } from '@content/tuning/radio-item';
import type { RadioStore } from '@game/stores/radio.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import styles from './RadioDial.module.css';

export type RadioDialProps = { readonly radio: RadioStore };

const { minKhz, maxKhz } = RADIO_ITEM_TUNING.band;
/** The scale's x from 20 to 280 in a 300-wide face. */
const scaleX = (khz: number): number => 20 + ((khz - minKhz) / (maxKhz - minKhz)) * 260;
/** Old sets print the MW scale in tens of kHz. */
const NUMERALS = [600, 700, 800, 1000, 1200, 1400, 1600];
const TICKS = Array.from({ length: Math.floor((maxKhz - 550) / 50) + 1 }, (_, i) => 550 + i * 50);

const fill = (template: string, values: Record<string, number>): string =>
  template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));

/**
 * The radio's face while raised (P11.7, GDD §7.3): the MW scale in tens of kHz with the red
 * pointer, the signal meter's needle (the tuned station's strength as the dial passes it, and the
 * antenna's direction-finding), the power lamp, the antenna's mark and the cell. Hidden at the hip.
 */
export function RadioDial({ radio }: RadioDialProps): ReactElement | null {
  const view = useStore(radio);
  if (!view.carried || !view.raised) return null;
  const x = scaleX(view.freqKhz);
  // The meter's needle sweeps −50° … +50° about its pivot.
  const angle = -50 + view.signalPct;
  const label = view.on
    ? fill(en.radio.label, { freq: view.freqKhz, signal: view.signalPct })
    : fill(en.radio.labelOff, { freq: view.freqKhz });
  return (
    <div className={styles.radio} role="img" aria-label={label} data-testid="radio-dial">
      <svg viewBox="0 0 300 120" className={styles.face} aria-hidden="true">
        <rect x="2" y="2" width="296" height="116" rx="10" className={styles.body} />
        <rect x="12" y="12" width="276" height="58" rx="4" className={styles.scale} />
        <text x="22" y="26" className={styles.band}>
          {en.radio.band}
        </text>
        {TICKS.map((k) => (
          <line
            key={k}
            x1={scaleX(k)}
            x2={scaleX(k)}
            y1={k % 100 === 0 ? 50 : 54}
            y2={60}
            className={styles.tick}
          />
        ))}
        {NUMERALS.map((k) => (
          <text key={k} x={scaleX(k)} y={44} className={styles.numeral}>
            {k / 10}
          </text>
        ))}
        <line x1={x} x2={x} y1={16} y2={66} className={styles.pointer} />
        {/* The signal meter. */}
        <g transform="translate(232 106)">
          <path d="M -26 -6 A 30 30 0 0 1 26 -6" className={styles.meterArc} />
          <line
            x1="0"
            y1="0"
            x2="0"
            y2="-28"
            className={styles.meterNeedle}
            transform={`rotate(${view.on ? angle : -50})`}
          />
        </g>
        <circle cx="30" cy="94" r="5" className={view.on ? styles.lampOn : styles.lampOff} />
        <text x="42" y="98" className={styles.small}>
          {view.on ? `${view.freqKhz} ${en.radio.khz}` : en.radio.off}
        </text>
        <text x="140" y="98" className={view.antenna ? styles.antennaOn : styles.antennaOff}>
          {en.radio.antenna}
        </text>
        <rect x="140" y="104" width="50" height="4" className={styles.cellTrack} />
        <rect
          x="140"
          y="104"
          width={(view.chargePct / 100) * 50}
          height="4"
          className={styles.cell}
        />
      </svg>
    </div>
  );
}
