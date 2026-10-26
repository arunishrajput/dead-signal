/**
 * Wet surfaces (P7.5, `engine/render/tsl/wetness.ts`, GDD §13: wet slate, the monsoon): how much
 * each kind of material soaks up (porosity: it darkens) and how far its water film goes (it
 * shines), the terrain's puddles, and the rain's ripples in every puddle. The wetness itself is the
 * weather's.
 */
export const WETNESS_TUNING = {
  /** Rings where drops land: a cell (m), rings a second per cell, how steep. */
  ripples: { cellM: 0.32, rate: 1.4, strength: 0.45 },
  /**
   * Puddles in the terrain: noise patches (`scaleM`, `cover`, `softness`) on flat ground
   * (geometry normal y between `flat`), filling as the wetness goes from `from` to `to`.
   */
  terrainPuddles: {
    scaleM: 7,
    cover: 0.28,
    softness: 0.1,
    flat: [0.975, 0.997] as const,
    from: 0.55,
    to: 0.9,
  },
  /** Porosity 0 (metal, glass) … 1 (soil); `film` caps the shine (leaves shed water). */
  materials: {
    bark: { porosity: 0.5 },
    foliage: { porosity: 0.25, film: 0.3 },
    grass: { porosity: 0.3, film: 0.2 },
    rock: { porosity: 0.2 },
    plant: { porosity: 0.3, film: 0.35 },
    wood: { porosity: 0.6 },
    paint: { porosity: 0.1 },
    metal: { porosity: 0.03 },
  },
} as const;
