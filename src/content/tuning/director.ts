/**
 * The Horror Director (P14.2, GDD §9; `game/ai/director/`): Left 4 Dead-style pacing that keeps
 * fear rhythmic. It reads tension, walks Relax → Build → Peak → Fade, and asks for scares, spawns
 * and creature moves within budgets. It never moves a creature itself.
 */
export type Pacing = 'relax' | 'build' | 'peak' | 'fade';
export const PACINGS: readonly Pacing[] = ['relax', 'build', 'peak', 'fade'];

/** GDD §9.1's scare classes. */
export type ScareClass =
  | 'ambient'
  | 'environmental'
  | 'apparition'
  | 'audio-psych'
  | 'object-memory'
  | 'jump'
  | 'meta';

export type DirectorTuning = {
  readonly tickHz: number;
  /** Tension 0–1: a weighted sum, eased with `smoothingS`. */
  readonly tension: {
    readonly fear: number;
    /** A creature within `proximityM` adds this × (1 − d / proximityM). */
    readonly proximity: number;
    readonly proximityM: number;
    readonly dark: number;
    /** The story's intensity tag (0–1). */
    readonly story: number;
    /** The quiet since the last scare: × smoothstep(quietFromS, quietFullS, quiet). */
    readonly quiet: number;
    readonly quietFromS: number;
    readonly quietFullS: number;
    /** Recent deaths take tension off (inverted): × min(1, deaths / 2). */
    readonly deaths: number;
    readonly smoothingS: number;
  };
  /** How long each state lasts, s (uniform between min and max). */
  readonly pacing: {
    readonly relax: { readonly minS: number; readonly maxS: number };
    readonly build: { readonly minS: number; readonly maxS: number };
    readonly peak: { readonly minS: number; readonly maxS: number };
    readonly fade: { readonly minS: number; readonly maxS: number };
    /** Build turns to Peak early when tension holds at or above this for `earlyPeakS`. */
    readonly earlyPeakTension: number;
    readonly earlyPeakS: number;
    /** A chase holds Peak past its time, up to this long in all, s. */
    readonly peakWhileChasedMaxS: number;
    /** Peak's main event comes this long after it begins, s. */
    readonly peakEventAfterS: number;
  };
  readonly scares: {
    /** The gap between scares in each state, s ([min, max]; null: none). */
    readonly gapS: { readonly [P in Pacing]: readonly [number, number] | null };
    /** Which classes each state may play. */
    readonly classes: { readonly [P in Pacing]: readonly ScareClass[] };
    /** Jump scares: at most one per this long, s, and one per Peak. */
    readonly jumpEveryS: number;
    /** No major scare within this of another, s. */
    readonly majorGapS: number;
    /** The same scare never again within this, s (whatever its own cooldown). */
    readonly repeatS: number;
    /** None in the first seconds after a load. */
    readonly afterLoadS: number;
    /** No candidate now: try again this soon, s. */
    readonly retryS: number;
  };
  /** Hallucinations (fear's chance a minute) come only in these states. */
  readonly hallucinationStates: readonly Pacing[];
  readonly chudail: {
    /** She's brought in (if not abroad) in these states, at night. */
    readonly spawnStates: readonly Pacing[];
    /** Not again within this of her leaving, s. */
    readonly respawnS: number;
    /** A failed spawn (no navmesh, no hidden point) is retried this soon, s. */
    readonly retryS: number;
    /**
     * In Build she's told roughly where the player is this often, s: a point `roughMinM`–`roughM`
     * from them, so she prowls near enough to stalk, not on top of them (the chase is Peak's).
     */
    readonly hintEveryS: number;
    readonly roughMinM: number;
    readonly roughM: number;
  };
  /**
   * The Pishach (P14.4, GDD §8.2): a pack is brought in, in these states, when the player is in
   * one of their zones on their nights and hours and none is abroad, `spawnM` off (behind the
   * player), not again within `respawnS` of the last pack leaving.
   */
  readonly pishach: {
    readonly spawnStates: readonly Pacing[];
    readonly respawnS: number;
    readonly retryS: number;
    readonly spawnM: readonly [number, number];
  };
  /**
   * The Nishi (P14.5, GDD §7.9): sent in these states when the player is alone (no creature within
   * `aloneM`, no chase), in darkness, not safe, at `minBpm` or more, `everyS` after the last.
   */
  readonly nishi: {
    readonly states: readonly Pacing[];
    readonly minBpm: number;
    readonly everyS: number;
    readonly aloneM: number;
  };
  /** GDD §9 "Adaptive": after `deaths` deaths in `windowS`, for `durationS`. */
  readonly mercy: {
    readonly deaths: number;
    readonly windowS: number;
    readonly durationS: number;
    readonly relaxScale: number;
    readonly chaseScale: number;
  };
};

/**
 * The Director's profiles (P15.4): a chapter picks one. `scares`: the Director chooses scares of
 * its own (the story's always play); `story`: the story's intensity tag in its tension, 0–1;
 * `relaxScale`: how long its calm lasts (× `pacing.relax`). Which creatures it may bring is the
 * chapter's creature set. `finale` (P18.7, the owner: the last night builds the pressure; a walk
 * on `hostile` sat calm 84% of 8 minutes).
 */
export const DIRECTOR_PROFILES = {
  quiet: { scares: false, story: 0, relaxScale: 1 },
  gentle: { scares: true, story: 0, relaxScale: 1 },
  normal: { scares: true, story: 0.3, relaxScale: 1 },
  hostile: { scares: true, story: 0.7, relaxScale: 1 },
  finale: { scares: true, story: 1, relaxScale: 0.5 },
} as const satisfies Record<
  string,
  { readonly scares: boolean; readonly story: number; readonly relaxScale: number }
>;
export type DirectorProfileId = keyof typeof DIRECTOR_PROFILES;

export const DIRECTOR_TUNING: DirectorTuning = {
  tickHz: 2,
  tension: {
    fear: 0.5,
    proximity: 0.25,
    proximityM: 40,
    dark: 0.1,
    story: 0.15,
    quiet: 0.1,
    quietFromS: 60,
    quietFullS: 300,
    deaths: 0.25,
    smoothingS: 4,
  },
  pacing: {
    relax: { minS: 60, maxS: 120 },
    build: { minS: 60, maxS: 180 },
    peak: { minS: 20, maxS: 60 },
    fade: { minS: 30, maxS: 30 },
    earlyPeakTension: 0.8,
    earlyPeakS: 3,
    peakWhileChasedMaxS: 120,
    peakEventAfterS: 3,
  },
  scares: {
    gapS: { relax: [45, 90], build: [18, 40], peak: [8, 15], fade: null },
    classes: {
      relax: ['ambient'],
      build: ['ambient', 'environmental', 'apparition', 'audio-psych', 'object-memory', 'meta'],
      peak: ['environmental', 'apparition', 'audio-psych', 'jump'],
      fade: [],
    },
    jumpEveryS: 360,
    majorGapS: 90,
    repeatS: 1200,
    afterLoadS: 20,
    retryS: 5,
  },
  hallucinationStates: ['build', 'peak'],
  chudail: {
    spawnStates: ['build', 'peak'],
    respawnS: 120,
    retryS: 5,
    hintEveryS: 60,
    roughMinM: 18,
    roughM: 35,
  },
  pishach: { spawnStates: ['build', 'peak'], respawnS: 180, retryS: 5, spawnM: [30, 45] },
  nishi: { states: ['build', 'peak'], minBpm: 90, everyS: 240, aloneM: 40 },
  mercy: { deaths: 2, windowS: 600, durationS: 300, relaxScale: 1.5, chaseScale: 0.9 },
};
