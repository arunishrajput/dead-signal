import { en } from '@content/strings/en';
import type { PlayStores } from '@game/stores/play-stores';
import { EndingCard } from '@ui/ending/EndingCard';
import type { ReactElement } from 'react';
import { useStore } from 'zustand';

/**
 * The flow's `ending` (P15.9): the ending's card over the black its sequence faded to, then the
 * credits (Continue, Enter, Esc, or after a while by itself).
 */
export function EndingScreen({
  play,
  onDone,
  reduceMotion,
}: {
  readonly play: PlayStores;
  readonly onDone: () => void;
  readonly reduceMotion: boolean;
}): ReactElement | null {
  const ending = useStore(play.story, (s) => s.ending);
  if (!ending) return null;
  return (
    <EndingCard
      text={en.story.endings[ending]}
      continueLabel={en.story.endingContinue}
      label={en.story.endingLabel.replace('{title}', en.story.endings[ending].meaning)}
      ending={ending}
      onDone={onDone}
      reduceMotion={reduceMotion}
    />
  );
}
