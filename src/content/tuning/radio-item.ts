import type { RadioItemTuning } from '../schemas/radio.schema';
import { RadioItemTuningSchema } from '../schemas/radio.schema';
import { NOISE_TUNING } from './noise';

export type { RadioItemTuning } from '../schemas/radio.schema';

/** The radio item (P11.7, GDD §7.3–7.4). */
export const RADIO_ITEM_TUNING: RadioItemTuning = RadioItemTuningSchema.parse({
  band: { minKhz: 531, maxKhz: 1602, stepKhz: 9, startKhz: 999 },
  sweepKhzPerS: 54,
  powerHoldS: 0.6,
  cellS: 20 * 60,
  withoutAntenna: 0.55,
  antennaFloor: 0.25,
  antennaPower: 3,
  staticRangeM: 40,
  staticPower: 2,
  noiseRadiusM: NOISE_TUNING.radiusM.radio,
  noisePulseHz: 4,
  earsTimeConstantS: 0.18,
  publishHz: 10,
});
