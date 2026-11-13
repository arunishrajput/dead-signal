/**
 * Death sequences (P14.8, GDD §7.7): a short first-person moment per killer before the death
 * screen (`game/player/death-sequence.ts`). The view snaps toward the killer in `turnS`, shakes,
 * then over the rest of `durationS` tips (`pitchDeg`, `rollDeg`) and falls (`dropM`) as the
 * screen closes in (`vignette`) and fills with static (`static`). Causes without one (a fall,
 * debug) go straight to the death screen.
 */
export type DeathSequenceDef = {
  readonly durationS: number;
  readonly turnS: number;
  /** Pitch at the end, degrees (positive: looking up, thrown back; negative: down). */
  readonly pitchDeg: number;
  readonly rollDeg: number;
  /** How far the eye falls by the end, m (knocked to the ground). */
  readonly dropM: number;
  /** Shake amplitude, degrees, strongest at the turn and fading. */
  readonly shakeDeg: number;
  readonly static: number;
  readonly vignette: number;
};

export const DEATH_SEQUENCES: Readonly<Record<string, DeathSequenceDef>> = {
  // She screams in your face and you're thrown back.
  chudail: {
    durationS: 1.7,
    turnS: 0.22,
    pitchDeg: 28,
    rollDeg: 14,
    dropM: 0.9,
    shakeDeg: 4,
    static: 0.35,
    vignette: 0.9,
  },
  // The second blow knocks you down: the ground comes up, the view on its side.
  pishach: {
    durationS: 1.8,
    turnS: 0.18,
    pitchDeg: -10,
    rollDeg: 72,
    dropM: 1.25,
    shakeDeg: 6,
    static: 0.15,
    vignette: 1,
  },
  // You turned to the voice: your head is snapped round to it, and the static takes you.
  nishi: {
    durationS: 1.4,
    turnS: 0.12,
    pitchDeg: 6,
    rollDeg: 0,
    dropM: 0.25,
    shakeDeg: 2,
    static: 1,
    vignette: 0.8,
  },
};
