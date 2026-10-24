import type { PlayerStatsStore } from '@game/stores/player-stats.store';
import type { ReactElement } from 'react';
import { useEffect } from 'react';
import { useStore } from 'zustand';
import styles from './DebugHud.module.css';

type DebugHudProps = {
  readonly stats: PlayerStatsStore;
  /** Called after every commit (the render-count check for the ≤10 Hz contract). */
  readonly onCommit?: () => void;
};

/**
 * `?debug`: stamina and torch battery from the player-stats store (ARCHITECTURE §7). Debug text,
 * so not in the strings table (CONVENTIONS §7). Each field is its own selector, and the store only
 * changes at ≤10 Hz when a shown value changes, so this re-renders rarely.
 */
export function DebugHud({ stats, onCommit }: DebugHudProps): ReactElement {
  const staminaPct = useStore(stats, (s) => s.staminaPct);
  const exhausted = useStore(stats, (s) => s.exhausted);
  const batteryPct = useStore(stats, (s) => s.batteryPct);
  const torchOn = useStore(stats, (s) => s.torchOn);
  const flickering = useStore(stats, (s) => s.torchFlickering);

  useEffect(() => {
    onCommit?.();
  });

  const torch = torchOn ? (flickering ? 'flicker' : 'on') : 'off';
  return (
    <section className={styles.hud} data-testid="debug-hud" aria-label="Player stats (debug)">
      <div className={styles.row}>
        <span className={styles.label}>stamina</span>
        <div className={styles.track}>
          <div
            className={`${styles.fill} ${exhausted ? styles.tired : ''}`}
            style={{ width: `${staminaPct}%` }}
          />
        </div>
        <span className={styles.value}>{staminaPct}</span>
      </div>
      <div className={styles.row}>
        <span className={styles.label}>torch {torch}</span>
        <div className={styles.track}>
          <div className={`${styles.fill} ${styles.battery}`} style={{ width: `${batteryPct}%` }} />
        </div>
        <span className={styles.value}>{batteryPct}%</span>
      </div>
    </section>
  );
}
