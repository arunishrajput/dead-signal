import type { DoorTuning } from '../schemas/doors.schema';
import { DoorTuningSchema } from '../schemas/doors.schema';
import { NOISE_TUNING } from './noise';

export type { DoorTuning } from '../schemas/doors.schema';

/**
 * Hinged doors (P10.4, ARCHITECTURE §10.4): a plank leaf on old iron hinges swings 100° in just
 * under a second, slow to start and to settle; a slam shuts it in under a fifth of one. Noise
 * from GDD §7.4 (a door opening 5 m, a slam 15 m); a door shutting or a latch rattling is quieter.
 */
export const DOOR_TUNING: DoorTuning = DoorTuningSchema.parse({
  openDeg: 100,
  swingS: 0.9,
  minSwingS: 0.25,
  easePower: 2.4,
  slamS: 0.18,
  slamPower: 2,
  rattle: { deg: 1.6, s: 0.36, knocks: 2 },
  blockMarginM: 0.1,
  focusHeightM: 1.35,
  creakChance: 0.45,
  noiseM: {
    open: NOISE_TUNING.radiusM.doorOpen,
    close: 4,
    slam: NOISE_TUNING.radiusM.doorSlam,
    locked: 4,
  },
  soundHeightM: 1,
});
