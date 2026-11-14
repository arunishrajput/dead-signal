import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * The story's own progress (P15.2): the once-only triggers that have fired. P15.4's chapter
 * manager adds the chapter's state. Game/meta state written on change, saved in the `story`
 * slice.
 */
export type StoryState = {
  readonly fired: readonly string[];
};

export type StoryStore = StoreApi<StoryState>;

export const INITIAL_STORY: StoryState = { fired: [] };

export function createStoryStore(): StoryStore {
  return createStore<StoryState>()(() => INITIAL_STORY);
}
