import { en } from '@content/strings/en';
import type { SettingsStore } from '@game/stores/settings.store';
import type { SubtitlesStore } from '@game/stores/subtitles.store';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';
import styles from './Subtitles.module.css';

export type SubtitlesProps = {
  readonly subtitles: SubtitlesStore;
  readonly settings: SettingsStore;
};

/**
 * The subtitle lines showing now (P9.7, GDD §11): speaker name, text, and a [radio] tag for
 * lines heard through the radio. Follows the subtitle settings (on, size, backing). A polite
 * live region, so screen readers announce new lines.
 */
export function Subtitles({ subtitles, settings }: SubtitlesProps): ReactElement | null {
  const cues = useStore(subtitles, (s) => s.cues);
  const { enabled, size, background } = useStore(settings, (s) => s.subtitles);
  if (!enabled) return null;
  const classes = [
    styles.subtitles,
    size === 'small' ? styles.small : size === 'large' ? styles.large : '',
    background ? styles.backed : '',
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div className={classes} aria-live="polite" data-testid="subtitles">
      {cues.map((cue) => (
        <p key={cue.key} className={styles.cue}>
          {cue.radio && <span className={styles.tag}>[{en.subtitles.radio}]</span>}
          <span className={styles.speaker}>{cue.speaker}:</span> {cue.text}
        </p>
      ))}
    </div>
  );
}
