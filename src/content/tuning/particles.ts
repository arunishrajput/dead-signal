import type { DripSettings } from '@engine/render/drips';
import type { MistSettings } from '@engine/render/mist';
import type { MoteSettings } from '@engine/render/motes';

/**
 * Ambient particles (P7.7, GDD §6.3, §13; `engine/render/motes.ts`, `drips.ts`, `mist.ts`): how
 * many come from the tier (`QualitySettings.particles`); these shape them, and say when they come
 * out. Lengths in metres.
 */
export const PARTICLES_TUNING: {
  /**
   * Fireflies on clear monsoon nights, near the ground round the player. Out at night only, fewer
   * under cloud (`cloudyShare` at full cover), gone once the rain passes `rainCut`.
   */
  readonly fireflies: MoteSettings & {
    readonly cloudyShare: number;
    readonly rainCut: readonly [number, number];
  };
  /** Dust in the air of shelters (rooms, the tunnel): seen in the torch's beam, faintly in a lamp's. */
  readonly dust: MoteSettings;
  /** Drips from shelters' eaves, from `wetFrom` to `wetTo` of the surfaces' wetness. */
  readonly drips: DripSettings & { readonly wetFrom: number; readonly wetTo: number };
  /**
   * Mist over the river: `base` thickness, more with the weather's ground fog (`perFogLayer` ×
   * its density, a fog bank makes it thick), by day only `dayShare` of it.
   */
  readonly mist: MistSettings & {
    readonly base: number;
    readonly perFogLayer: number;
    readonly dayShare: number;
  };
} = {
  fireflies: {
    boxM: [44, 3.4, 44],
    offsetYM: -0.1,
    sizeM: 0.03,
    minPixels: 2.2,
    wanderM: 0.8,
    wanderPeriodS: [5, 11],
    region: 'outside',
    glow: { color: '#d6ff5c', gain: 9, periodS: [2.2, 5.5], onShare: 0.28 },
    ambientGain: 0,
    lightGain: 0,
    nearFadeM: 0.4,
    maxShelters: 8,
    shelterRangeM: 40,
    cloudyShare: 0.35,
    rainCut: [0.02, 0.2],
  },
  dust: {
    // P10.5b: fine dust caught in a beam, not a snow of orbs round every bulb (bloom, P8.1, came
    // after P7.7's tuning: specks by a bulb reached ~100, blooming into orbs a few cm wide).
    // Three quarters of the tier's count (High: ~9 a cubic metre).
    boxM: [7, 3.4, 7],
    offsetYM: -0.3,
    sizeM: 0.0012,
    minPixels: 1.5,
    wanderM: 0.25,
    wanderPeriodS: [8, 18],
    region: 'inside',
    glow: null,
    // A speck a pixel or two wide is mostly dimmed by the area it's drawn over (∝ 1/d² on top of
    // the light's 1/d²), so the gain is high and the sprite capped at `maxLight`: near white once
    // exposed, a glint at most in the half-resolution bloom. The ambient alone barely shows. A
    // speck can't out-shine the torch's own hot spot on a wall behind it (the torch is at the eye),
    // so in a small room the beam shows only the near few and those against darker ground.
    ambientGain: 0.1,
    lightGain: 4,
    // The torch's beam (14° half-angle in the volume) counts whole; a bulb's or tube's 85–90° cone
    // only below it (within 16–40° of its axis), at a twentieth.
    beam: { innerDeg: 16, outerDeg: 40, wideShare: 0.05 },
    maxLight: 3,
    density: 0.75,
    // Nearer, a speck would be drawn several pixels wide: gone instead.
    nearFadeM: 0.35,
    maxShelters: 8,
    shelterRangeM: 12,
  },
  drips: {
    spacingM: 0.45,
    overhangM: 0.12,
    rangeM: 30,
    periodS: { wet: [2.5, 7], downpour: [0.35, 1.1] },
    gravityMps2: 9.81,
    // Eave drops are bigger than raindrops, and catch more light.
    widthM: 0.011,
    minPixels: 1.3,
    exposureS: 0.035,
    maxStreakM: 0.35,
    ambientGain: 6,
    lightGain: 0.15,
    wetFrom: 0.45,
    wetTo: 0.85,
  },
  mist: {
    sizeM: [16, 22],
    spacingM: 13,
    jitterM: 2.5,
    heightsM: [0.7, 1.6],
    opacity: 0.55,
    noiseScaleM: 7,
    driftMps: 0.6,
    rangeM: 220,
    nearFadeM: 6,
    edgeOnM: 1.2,
    ambientGain: 1.4,
    base: 0.45,
    perFogLayer: 12,
    dayShare: 0.3,
  },
};
