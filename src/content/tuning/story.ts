/** The story's timings (P15.4). */
export const STORY_TUNING = {
  /**
   * A new game in the open world without `?spawn=` or `?time=` starts the story (P16.1): the
   * Prologue's dusk at this POI's marker (the dead jeep at the landslide barricade), the torch only.
   */
  newGame: {
    spawn: 'poi:barricade',
    /** Facing down the road to the barricade and the slip (the player's yaw: 0 faces −z). */
    yawDeg: -86,
  },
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
    /**
     * The Signal wakes a set whose cells are low to at least this charge (cells; 1 is
     * `RADIO_ITEM_TUNING.cellS` of play): the broadcast and its riddle need the set on, and the
     * world holds one pickup of cells (P18.6: a flat set at midnight soft-locked the night).
     */
    signalMinCharge: 0.25,
    /**
     * Played at real midnight (GDD §5's easter egg: the browser clock between these), an extra
     * line this far in: the Vetala remarks on the late hour where you are. P17.5: and the
     * broadcast runs `extendS` longer, with tale fragments after its outro (`afterS` past its end).
     */
    realMidnight: {
      from: '00:00',
      until: '00:30',
      line: 'line:real-midnight-1',
      at: 4,
      extendS: 18,
      extras: [
        { line: 'line:n4-tale-counting-girl-1', afterS: 2 },
        { line: 'line:n3-tale-washerwoman-1', afterS: 9 },
      ],
    },
  },
  /** The riddles (P15.7, GDD §4.1). */
  riddle: {
    /**
     * After the broadcast, the Vetala asks this long later (P16.3: room for a reaction, Bhola's
     * after his name); the words come on when it's asked.
     */
    startAfterS: 13,
    askS: 10,
    /** Holding `interact` on a word this long speaks it; the dial within this of a word's channel. */
    holdS: 3,
    toleranceKhz: 4.5,
    /** A right answer's truth plays this long before dawn. */
    truthS: 8,
    /** A wrong answer's hunt (the Director at Peak) before dawn, s. */
    huntS: 180,
    /** The Third Call: three calls this far apart from behind, this far back; turned toward. */
    thirdGapS: 3,
    thirdBehindM: 8,
    thirdFaceDeg: 50,
    /** Silence without the tales: the emptiness, then the Vetala takes him this long after. */
    emptyDieS: 9,
  },
} as const;
