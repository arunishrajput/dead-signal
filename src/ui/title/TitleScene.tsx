import type { CSSProperties, ReactElement, ReactNode } from 'react';
import { NIGHT } from './night';
import { RainWindow } from './RainWindow';
import styles from './TitleScene.module.css';
import '../menu/menu-fonts.css';

export type TitleSceneProps = {
  /** Reduce Motion: still rain, a steady mast light. */
  readonly still: boolean;
  /** Wiped into the misted fanlight; null for none (the credits). */
  readonly wordmark: string | null;
  /** What stands on the sill (the radio). */
  readonly onSill?: ReactNode;
  /** Over the scene: the notice, the slot list, the credits. */
  readonly children?: ReactNode;
};

const percent = (f: number): string => `${(f * 100).toFixed(3)}%`;

/**
 * The title's room (GDD §11, P12.5): a dark wall, an old painted window onto the monsoon night
 * (a fanlight over two casements), and the sill in front of it, lit only by whatever stands on it.
 * Everything here is decoration; the controls come in `onSill` and `children`.
 */
export function TitleScene({ still, wordmark, onSill, children }: TitleSceneProps): ReactElement {
  const transom = { top: percent(NIGHT.transomY) } as CSSProperties;
  const mullion = { left: percent(NIGHT.mullionX), top: percent(NIGHT.transomY) } as CSSProperties;
  return (
    <div className={styles.scene}>
      <div className={styles.window} aria-hidden="true">
        <div className={styles.panes}>
          <RainWindow still={still} wordmark={wordmark} />
          <div className={styles.transom} style={transom} />
          <div className={styles.mullion} style={mullion} />
        </div>
      </div>
      <div className={styles.sill} aria-hidden="true" />
      {onSill && <div className={styles.onSill}>{onSill}</div>}
      {children}
    </div>
  );
}
