import type { EndingId } from '@content/narrative/endings';
import type { ChapterId, HintAction } from '@content/schemas/narrative.schema';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

/**
 * The story's own progress (P15.2): the once-only triggers that have fired, the sequence running
 * (P15.3). P15.4's chapter
 * manager adds the chapter's state. Game/meta state written on change, saved in the `story`
 * slice.
 */
export type StoryState = {
  readonly fired: readonly string[];
  /** The sequence running (P15.3), or null: a save taken mid-way skips it to its end on load. */
  readonly running: string | null;
  /** The chapter last started (P15.4; saved): null before a new game's first. */
  readonly chapter: ChapterId | null;
  /** The chapter card showing (not saved): `closing` while the world fades to it at a dawn. */
  readonly card: {
    readonly chapter: ChapterId;
    readonly seq: number;
    readonly closing: boolean;
  } | null;
  /** The ending reached this session (P15.9; not saved: its flag is): the ending card, the credits. */
  readonly ending: EndingId | null;
  /** The key hint showing (P16.1's tutorial; not saved): its actions, `seq` per hint shown. */
  readonly hint: { readonly actions: readonly HintAction[]; readonly seq: number } | null;
};

export type StoryStore = StoreApi<StoryState>;

export const INITIAL_STORY: StoryState = {
  fired: [],
  running: null,
  chapter: null,
  card: null,
  ending: null,
  hint: null,
};

export function createStoryStore(): StoryStore {
  return createStore<StoryState>()(() => INITIAL_STORY);
}
