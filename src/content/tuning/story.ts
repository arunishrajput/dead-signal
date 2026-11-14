/** The story's timings (P15.4). */
export const STORY_TUNING = {
  /** A chapter card: the world fades to it (at a dawn), it holds, it fades back to the world, s. */
  card: { closeS: 1.2, holdS: 3.2, openS: 1.6 },
  /** The chapter manager's checks a second (the hold, the chapter's end). */
  chaptersHz: 4,
} as const;
