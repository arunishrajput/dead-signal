import type { AwarenessTuning, HearingTuning, SightTuning } from '@engine/ai/perception';
import type { MoverTuning } from '@engine/ai/steering';

/**
 * What the creature runtime needs of every kind (P14.2b, ARCHITECTURE §15): senses, eye heights,
 * the mover and the catch. Each kind's tuning (`content/creatures/<id>.ts`) has these and the
 * numbers its own brain uses.
 */
export type CreatureKindTuning = {
  readonly sight: SightTuning;
  readonly hearing: HearingTuning;
  readonly awareness: AwarenessTuning;
  /** Eye height above the feet, m (upright; crawling, `crawlEyeM`). */
  readonly eyeM: number;
  readonly crawlEyeM: number;
  readonly mover: MoverTuning;
  /** Gentle mode (`accessibility.gentle`, "slower chases"): run and sprint × this. */
  readonly gentleChaseScale: number;
  readonly catch: {
    /** The scream before the screen goes (the death sequence), s. */
    readonly screamS: number;
  };
};
