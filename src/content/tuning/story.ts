/** The story's timings (P15.4). */
export const STORY_TUNING = {
  /** A chapter card: the world fades to it (at a dawn), it holds, it fades back to the world, s. */
  card: { closeS: 1.2, holdS: 3.2, openS: 1.6 },
  /** The chapter manager's checks a second (the hold, the chapter's end). */
  chaptersHz: 4,
  /** The Midnight Broadcast (P15.5, GDD §2.4 rule 1). */
  broadcast: {
    /** The own-name line says the name this far in: ears open then, it's heard. */
    nameAtS: 1,
    /** Hearing it: the heart's spike (BPM) and the game minutes lost when the broadcast ends. */
    nameFearBpm: 60,
    lostMinutes: 20,
    /** The blackout that loses them, s (the screen to black and back). */
    blackoutS: 2.4,
    /** The player's set tunes here when the broadcast takes every radio (the Signal). */
    signalKhz: 1008,
  },
} as const;
