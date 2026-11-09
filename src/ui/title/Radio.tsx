import { en } from '@content/strings/en';
import type { ReactElement, ReactNode } from 'react';
import styles from './Radio.module.css';
import '../menu/menu-fonts.css';

export type RadioProps = {
  /** The dial in its window (the title's `DialMenu`); an unlit, idle dial when absent. */
  readonly children?: ReactNode;
};

const FRETS = 9;

/**
 * The set on the sill (GDD §11, P12.5): a 1980s Indian valve radio in a teak cabinet, a cloth
 * grille behind wooden frets with the maker's brass badge, and the long dial window below it
 * (the menu). Its dial lamp is the room's light: the halo spills onto the glass and the sill.
 */
export function Radio({ children }: RadioProps): ReactElement {
  const s = en.title.radio;
  return (
    <div className={styles.radio}>
      <div className={styles.halo} aria-hidden="true" />
      <div className={styles.cabinet}>
        <div className={styles.grille} aria-hidden="true">
          <div className={styles.frets}>
            {Array.from({ length: FRETS }, (_, i) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: fixed decorative bars, never reordered
              <span key={i} />
            ))}
          </div>
          <div className={styles.badge}>
            <span className={styles.maker} lang="hi">
              {s.maker}
            </span>
            <span className={styles.makerLatin}>{s.makerLatin}</span>
          </div>
        </div>
        <div className={styles.dial}>
          {/* `false` and null both mean no dial yet (a conditional child). */}
          {children || (
            <div className={styles.idle} aria-hidden="true">
              <div className={styles.idleFace} />
              <div className={styles.idleControls} />
            </div>
          )}
        </div>
        <span className={styles.model} aria-hidden="true">
          {s.model}
        </span>
      </div>
      <div className={styles.feet} aria-hidden="true" />
    </div>
  );
}
