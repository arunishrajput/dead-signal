import { z } from 'zod';

const Positive = z.number().positive();
const NonNegative = z.number().nonnegative();

/** What an interactable is to the player (ARCHITECTURE §14); it picks the default prompt verb. */
export const INTERACT_KINDS = ['pickup', 'use', 'open', 'read', 'examine', 'hide', 'tune'] as const;
export type InteractKind = (typeof INTERACT_KINDS)[number];

/** The prompt's verbs (GDD §11: "a tiny glyph and verb near the reticle"); text in the strings. */
export const VERBS = [
  'pickUp',
  'use',
  'open',
  'close',
  'read',
  'examine',
  'hide',
  'tune',
  'ring',
  'lift',
  'place',
  'light',
  'driveNail',
  'pourSalt',
  'unlock',
  'locked',
  'leave',
  'play',
  'rest',
  'plug',
  'putOn',
  'search',
  'speak',
  // P17: the baoli's valves, the mast's ladder, the generator, its fuel, the transmitter's switch.
  'turn',
  'climb',
  'crank',
  'pour',
  'pull',
] as const;
export type VerbId = (typeof VERBS)[number];

/**
 * What a prefab's interactable spot (`PoiPrefab.interactables`, by its `kind`) does when used: its
 * interact kind, its verb and an optional hold. Spots whose kind has no entry aren't interactable
 * yet (a lantern, a kettle: dressing until a later phase gives them a use).
 */
export const SpotInteractionSchema = z.object({
  kind: z.enum(INTERACT_KINDS),
  verb: z.enum(VERBS),
  /** Seconds to hold `interact` (a hold ring); 0 is a press. */
  holdS: NonNegative.default(0),
});
export type SpotInteraction = z.output<typeof SpotInteractionSchema>;

export const SpotInteractionsSchema = z.record(z.string().min(1), SpotInteractionSchema);

/**
 * Focus and the hint (P11.1, ARCHITECTURE §14): the centre ray's reach, the cone around it, how a
 * cone pick's line of sight is judged, and the hint's look. Lengths in metres, angles in degrees.
 */
export const InteractionTuningSchema = z.object({
  /** From the eye: the centre ray's length and the farthest a cone pick may be. */
  reachM: Positive,
  /** A point within this angle of the view's centre can take focus. */
  coneDeg: z.number().positive().max(45),
  /**
   * A cone pick's line-of-sight ray may stop this short of its point and still see it (the point
   * sits on or just inside the prop it marks).
   */
  sightSlackM: NonNegative,
  /** The registry's grid cell (≥ `reachM`, so a query reads the 3 × 3 cells around the eye). */
  gridCellM: Positive,
  /** After a try at something locked without its key, the prompt says Locked this long. */
  lockedNoteS: Positive,
  /**
   * A press just before something comes into focus still counts while `interact` is held this long
   * after it (a press on the frame focus flickers isn't lost), s.
   */
  pressBufferS: z.number().min(0).max(0.5),
  /**
   * GDD §11 "subtle": the focused thing's own mesh, lit as it is, brightened by a warm share,
   * rim-weighted and breathing (nothing shows in the dark: it multiplies the surface's light).
   */
  hint: z.object({
    /** The tint of the lift (linear RGB; 1 = neutral). */
    color: z.tuple([NonNegative, NonNegative, NonNegative]),
    /** How much brighter at the silhouette, at the breath's peak (0.3: 30 %). */
    strength: z.number().min(0).max(1),
    /** Rim sharpness: (1 − |n·v|)^p. */
    power: z.number().min(0.5).max(8),
    /** The share lit face-on (a door seen square has no rim in view: its edges are in the frame). */
    fill: z.number().min(0).max(1),
    /** The breath: its rate and how far it dips (0: steady). */
    pulseHz: NonNegative,
    pulseDepth: z.number().min(0).max(1),
    /** The shell's push along its normals, over the surface it covers. */
    inflateM: NonNegative,
  }),
});
export type InteractionTuning = z.output<typeof InteractionTuningSchema>;
