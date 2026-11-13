import type { InteractionTuning } from '../schemas/interaction.schema';
import { InteractionTuningSchema } from '../schemas/interaction.schema';

export type { InteractionTuning } from '../schemas/interaction.schema';

/** Focus (GDD §11, ARCHITECTURE §14: 2.2 m and 15°) and the focus hint (P11.1). */
export const INTERACTION_TUNING: InteractionTuning = InteractionTuningSchema.parse({
  reachM: 2.2,
  coneDeg: 15,
  sightSlackM: 0.15,
  gridCellM: 8,
  lockedNoteS: 1.5,
  pressBufferS: 0.15,
  hint: {
    color: [1, 0.82, 0.6],
    strength: 0.45,
    power: 2.5,
    fill: 0.35,
    pulseHz: 0.5,
    pulseDepth: 0.4,
    inflateM: 0.003,
  },
});
