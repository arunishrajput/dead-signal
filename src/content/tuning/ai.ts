/**
 * The creatures' shared learning and memory numbers (GDD §8.1 "She learns", §8.2 scent): how the
 * player's habits are tracked and what they do. Each creature's own senses (cone, ranges, hearing,
 * awareness) come with its content (P13.7: `content/creatures/*`).
 */
export type AiTuning = {
  /** The chance a searching creature checks a hide spot she did NOT see you enter (GDD §8.1). */
  readonly learning: {
    /** With nothing learned yet. */
    readonly base: number;
    /** Added per successful hide (she searched near and missed you) in a spot of that kind. */
    readonly step: number;
    readonly cap: number;
  };
  /** Routes the player repeats (GDD §8.1 "repeated routes get ambushed"). */
  readonly routes: {
    /** Side of a route cell, m: the player's path is counted per cell entered. */
    readonly cellM: number;
    /** Counts fade as e^(−decayPerMin × minutes of play). */
    readonly decayPerMin: number;
    /** The player's cell is sampled this often. */
    readonly sampleHz: number;
    /** At most this many cells are kept; a new one evicts the faintest. */
    readonly maxCells: number;
    /** A cell passed this many times (after decay) is habit 0.5: habit = n / (n + habitPasses). */
    readonly habitPasses: number;
    /** Cells that fade below this count are forgotten. */
    readonly pruneBelow: number;
  };
  /** How the player uses the torch (GDD §8.1 "she reacts to your flashlight habits"). */
  readonly torch: {
    /** Time constant of the torch-on share and the toggles-a-minute averages, s. */
    readonly emaS: number;
  };
  /** The player's scent trail (GDD §8.2: the Pishach follow your path from the last 30 s). */
  readonly scent: {
    /** Trail points kept (≥ sampleHz × maxAgeS). */
    readonly capacity: number;
    readonly sampleHz: number;
    readonly maxAgeS: number;
  };
};

export const AI_TUNING: AiTuning = {
  learning: {
    // GDD §8.1: +20 % per fooled hide of a kind, capped at 80 %. The base is 20 %: before she has
    // learned anything she still checks one spot in five that she didn't see you enter, so even a
    // first hide is never a sure thing; three fooled hides of one kind reach the cap
    // (0.2 → 0.4 → 0.6 → 0.8), which pushes the player to vary where they hide.
    base: 0.2,
    step: 0.2,
    cap: 0.8,
  },
  routes: {
    // About two lanes of road: coarse enough to read as a route, fine enough to lay an ambush on.
    cellM: 12,
    // Half-life ln 2 / 0.02 ≈ 35 minutes of play, about two nights (20:00–04:30 at 30× is ~17 min):
    // a route kept across nights stays a habit, one taken once fades.
    decayPerMin: 0.02,
    sampleHz: 2,
    maxCells: 512,
    habitPasses: 3,
    pruneBelow: 0.05,
  },
  torch: { emaS: 120 },
  scent: { capacity: 64, sampleHz: 2, maxAgeS: 30 },
};
