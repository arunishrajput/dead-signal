import { en } from '@content/strings/en';
import { STORY_TUNING } from '@content/tuning/story';
import type { PlayStores } from '@game/stores/play-stores';
import type { CSSProperties, ReactElement } from 'react';
import { useStore } from 'zustand';
import '../menu/menu-fonts.css';
import styles from './ChapterCard.module.css';

const T = STORY_TUNING.card;

/**
 * A chapter's card (P15.4, GDD §4): black, the night's number and its Devanagari title over the
 * romanization and meaning. At a dawn the world fades to it first (`closing`); it holds, then
 * fades back to the world. It never takes input (the game runs on behind it).
 */
export function ChapterCard({ play }: { readonly play: PlayStores }): ReactElement | null {
  const card = useStore(play.story, (s) => s.card);
  if (!card) return null;
  const text = en.story.chapters[card.chapter];
  const timing = {
    '--in': `${card.closing ? T.closeS : 0}s`,
    '--hold': `${(card.closing ? T.closeS : 0) + T.holdS}s`,
    '--out': `${T.openS}s`,
  } as CSSProperties;
  return (
    <div
      key={card.seq}
      className={styles.card}
      style={timing}
      role="status"
      aria-live="polite"
      data-testid="chapter-card"
      data-chapter={card.chapter}
    >
      <p className={styles.kicker}>
        <span lang="hi">{text.kickerHi}</span> · {text.kicker}
      </p>
      <h1 className={styles.title} lang="hi">
        {text.titleHi}
      </h1>
      <p className={styles.meaning}>
        {text.title} · {text.meaning}
      </p>
    </div>
  );
}
