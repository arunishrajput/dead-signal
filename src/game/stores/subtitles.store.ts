import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/** One subtitle on screen (P9.7): already in the player's language. */
export type SubtitleCue = {
  /** Stable while it shows (React key). */
  readonly key: string;
  readonly speaker: string;
  readonly text: string;
  /** Heard through the radio: shown with a [radio] tag (GDD §11). */
  readonly radio: boolean;
};

export type Subtitles = { readonly cues: readonly SubtitleCue[] };
export type SubtitlesStore = StoreApi<Subtitles>;

/**
 * What the subtitle UI shows. Created once by the app (the UI lives outside the game's tree);
 * the voice system publishes to it only when the visible cues change.
 */
export function createSubtitlesStore(): SubtitlesStore {
  return createStore<Subtitles>()(() => ({ cues: [] }));
}
