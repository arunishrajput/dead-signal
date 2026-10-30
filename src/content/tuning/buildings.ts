import { z } from 'zod';

/**
 * POIs in the open world (P10.3, `game/world/WorldBuildings.tsx`, ARCHITECTURE §10.4): when a
 * POI's prefab is built, shown as a shell, and given its interior, props and colliders; the
 * builder's time per frame; and the looks of the merged prop materials (P10.7 props: one mesh per
 * material, vertex-coloured). Lengths in metres, from the player's feet to the nearest point of a
 * POI's shell bounds (in plan).
 */
const Positive = z.number().positive();
const NonNegative = z.number().nonnegative();

const PropMaterialSchema = z.object({
  /** How much water it soaks up when outdoors (`wetMaterial`, P7.5); 0 metal, glass … 1 soil. */
  porosity: z.number().min(0).max(1),
  /** How far the water film goes (default 1). */
  film: z.number().min(0).max(1).optional(),
});

export const BuildingsTuningSchema = z.object({
  /**
   * Within this the interior (partitions, indoor pieces, interior props) shows and the colliders
   * exist (PRD: full detail within ~120 m).
   */
  nearM: Positive,
  /** The interior and its props dissolve in (a Bayer dither) over this band inside `nearM`. */
  fadeM: Positive,
  /** Tier switches wait until the distance is this far past a boundary (no flicker). */
  hysteresisM: NonNegative,
  /**
   * A build starts this far beyond the view distance (`viewDistanceRings` × the chunk size), so
   * the shell is ready when the POI comes into view.
   */
  buildMarginM: NonNegative,
  /** A POI's size before it's built, when it has no pad. */
  defaultRadiusM: Positive,
  /**
   * Main-thread build time per frame: in play (streaming's share; P10.2's builder overruns only by
   * one step) and behind the loading screen (like the terrain's 12 ms).
   */
  budgetMs: z.object({ play: Positive, loading: Positive }),
  /** Parked colliders (a POI gone out of `nearM`) wait this far below their place. */
  parkDropM: Positive,
  /** Give up waiting for the kit's texture sets and the props' models (what loaded shows). */
  waitMs: z.object({ textures: Positive, models: Positive }),
  props: z.object({
    /** Outdoor props by material name (P10.7: `wood`, `rope`, `paint`…); others get `fallback`. */
    materials: z.record(z.string(), PropMaterialSchema),
    fallback: PropMaterialSchema,
    /**
     * A lantern's chimney and the like: see-through (the glb's opacity, ×`opacity`), never in
     * shadow maps; dry.
     */
    glass: z.object({ opacity: z.number().min(0).max(1) }),
    /** A flame glows by its colour × `intensity` (an HDR value: blooms); P10.5 drives it. */
    flame: z.object({ intensity: Positive }),
  }),
});

export type BuildingsTuning = z.output<typeof BuildingsTuningSchema>;

export const BUILDINGS_TUNING: BuildingsTuning = BuildingsTuningSchema.parse({
  nearM: 120,
  fadeM: 15,
  hysteresisM: 8,
  buildMarginM: 48,
  defaultRadiusM: 30,
  budgetMs: { play: 1, loading: 12 },
  parkDropM: 10_000,
  waitMs: { textures: 15_000, models: 20_000 },
  props: {
    // Porosities as WETNESS_TUNING's kinds (wood 0.6, paint 0.1, metal 0.03).
    materials: {
      wood: { porosity: 0.6 },
      rope: { porosity: 0.65 },
      jute: { porosity: 0.7 },
      paint: { porosity: 0.1 },
      metal: { porosity: 0.03 },
      plastic: { porosity: 0.05 },
      concrete: { porosity: 0.45 },
      dial: { porosity: 0.05 },
    },
    fallback: { porosity: 0.3 },
    glass: { opacity: 1 },
    flame: { intensity: 6 },
  },
});
