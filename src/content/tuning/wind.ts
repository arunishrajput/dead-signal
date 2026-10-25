/**
 * The open world's wind (P5.6, `engine/render/wind.ts`): the monsoon blows from the south-west,
 * gusting in waves that roll across the forest. P7's weather scales it (storms on Night 5).
 */
export type WindTuning = {
  /** Where the wind blows towards, degrees from +z (north) towards +x (east). */
  readonly directionDeg: number;
  /** Base strength: 0 calm, 1 a stiff wind. */
  readonly strength: number;
  readonly gust: {
    /** Extra strength in a gust, as a fraction of the base. */
    readonly amount: number;
    readonly scaleM: number;
    readonly speedMps: number;
  };
  readonly wander: { readonly deg: number; readonly periodS: number };
};

export const WIND_TUNING: WindTuning = {
  directionDeg: 45,
  strength: 0.4,
  gust: { amount: 1.2, scaleM: 70, speedMps: 9 },
  wander: { deg: 25, periodS: 150 },
};
