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
const Fraction = z.number().min(0).max(1);

/** An interior lamp's look by its kind (P10.5, `game/world/poi-interiors.ts`). */
const LampPresetSchema = z.object({
  /** Colour temperature, K (a prefab light's `color` overrides it). */
  kelvin: z.number().min(1000).max(12_000),
  /** Linear multiplier on the temperature's colour (a tube's green). */
  tint: z.tuple([NonNegative, NonNegative, NonNegative]),
  /** Candela at full output (a prefab light's `intensity` overrides it). */
  candela: Positive,
  /** Where its light ends, m (a prefab light's `rangeM` overrides it). */
  rangeM: Positive,
  /** A spot facing down: its cone's half-angle (≤ 90°) and penumbra. */
  angleDeg: z.number().positive().max(90),
  penumbra: Fraction,
  /**
   * Its unsteadiness (a `buzz` flicker): the depth at the prefab light's `flicker` 0 and 1, and
   * its rate. Depth 0 is steady.
   */
  flicker: z.object({ depth: z.tuple([Fraction, Fraction]), hz: Positive }),
  /** Wants one of the light pool's shadowed slots. */
  shadow: z.boolean(),
  /** What glows with it: a bare bulb, a tube, or its prop's `flame` (lanterns, oil lamps). */
  glow: z.enum(['bulb', 'tube', 'flame']),
});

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
  /** A Deep Sthaan's lamp coming up as its diya is lit (P12.4), seconds. */
  shrineLightS: Positive,
  /** A lamp the story switches (P17: the station's with the generator), fading over, seconds. */
  storyLampS: Positive,
  /**
   * Main-thread build time per frame: in play (streaming's share; P10.2's builder overruns only by
   * one step) and behind the loading screen (like the terrain's 12 ms).
   */
  budgetMs: z.object({ play: Positive, loading: Positive }),
  /**
   * Finishing a POI's kit (one slot's pieces concatenated) pauses after this many vertices (a
   * slice can stop there; P17: the relay station's paint slot took 2.3 ms in one step).
   */
  finishVerticesPerStep: Positive,
  /** Parked colliders (a POI gone out of `nearM`) wait this far below their place. */
  parkDropM: Positive,
  /** In play a POI's colliders come into place this many a frame (P10.8: all at once, 2.3 ms). */
  collidersPerStep: Positive,
  /**
   * A POI's shell casts while its bounds are within the sun's cascades' reach (the tier's
   * `sunDistanceM`) plus this, m; further off, its shadow could only land where they draw if it
   * were longer than this (an 8 m roof, the sun under 11°, dusk's last light). Every kit slot is
   * a draw per cascade it is in, and a cascade takes in casters far toward the sun (P10.8).
   */
  sunShadowM: Positive,
  /**
   * Outside doors' leaves cast within the sun's reach plus this, m (P18.1): a 2 m leaf's shadow
   * is never long enough to need `sunShadowM`'s margin, and each is a draw in every map it falls
   * in (the bazaar's leaves at 70 m were in Low's one cascade). A lamp lighting a shut door from
   * inside is in the pool only when near, well within this.
   */
  leafShadowM: Positive,
  /** A swinging door's reach for the shadowed lamps' redraws (its leaf's width and more), m. */
  leafMoverM: Positive,
  /**
   * Pickups (papers, keys, cells) draw within this of the player, m (P16.8): further off one is a
   * few pixels at most, and each is a draw (six more in a shadowed lamp's cube map).
   */
  pickupDrawM: Positive,
  /**
   * Give up waiting for the kit's texture sets and the props' models (what loaded shows). A
   * failure settles at once; this caps only loads still in flight: a slow first visit waits on
   * the loading screen rather than drawing the spawn's buildings flat for the session (P18.6:
   * 15 / 20 s was under the world-core download at 17 Mbps).
   */
  waitMs: z.object({ textures: Positive, models: Positive }),
  props: z.object({
    /** Merging a POI's props pauses after this many vertices (a slice can stop there). */
    mergeVerticesPerStep: Positive,
    /** Outdoor props by material name (P10.7: `wood`, `rope`, `paint`…); others get `fallback`. */
    materials: z.record(z.string(), PropMaterialSchema),
    fallback: PropMaterialSchema,
    /**
     * A lantern's chimney and the like: see-through (the glb's opacity, ×`opacity`), never in
     * shadow maps; dry.
     */
    glass: z.object({ opacity: z.number().min(0).max(1) }),
    /**
     * A flame glows by its colour × `intensity` (an HDR value: blooms) × its lamp's level (P10.5:
     * a lantern or oil lamp light in the same layer of the POI).
     */
    flame: z.object({ intensity: Positive }),
  }),
  /**
   * Interiors (P10.5, `game/world/poi-interiors.ts`, ARCHITECTURE §10.4): each room an ambient
   * volume (the sky's fill and reflection dim inside), its reverb space; roofs shelters; lamps in
   * the light pool; the interior drawn only from inside or through a nearby portal.
   */
  interiors: z.object({
    /** Hemisphere fill and environment scales deep inside a room (ambient volumes, P6.4). */
    ambient: Fraction,
    environment: Fraction,
    /** The override fades in over this inside the walls (the doorway's depth, about). */
    fadeM: Positive,
    /** The camera counts as inside a room this far past its walls (standing in a doorway). */
    insideMarginM: NonNegative,
    /**
     * From outside, the interior shows only while a portal (a door or window opening; a shut
     * door doesn't count) within `portalM` faces the camera and is in its view; it dissolves out
     * over the last `portalFadeM`. `portalMarginM` widens each portal's bounding sphere for the
     * view test (a turn between two tests).
     */
    portalM: Positive,
    portalFadeM: Positive,
    portalMarginM: NonNegative,
    /** The view test's rate (a system). */
    visibilityHz: Positive,
    /** A door hangs in a portal when its leaf's middle is this close to the opening's. */
    doorMatchM: Positive,
    /**
     * Light pool priority of interior lamps (streetlights' is 1): outside, the player in one of the
     * POI's rooms, and (P10.5b) in the lamp's own room, so its lamps take the shadowed slots first.
     */
    priority: z.object({ outside: Positive, inside: Positive, room: Positive }),
    /**
     * P10.5b: an interior lamp in an unshadowed slot (Low, Medium, or the shadowed ones taken)
     * lights through its walls, so while the camera isn't in its room its range is × this share
     * (eased over the pool's slot fade): its pool stays round its feet, the leak outside shrinks.
     */
    bareRangeShare: Fraction,
    /** Presets by `PrefabLight.kind`. */
    lamps: z.object({
      bulb: LampPresetSchema,
      tube: LampPresetSchema,
      lantern: LampPresetSchema,
      'oil-lamp': LampPresetSchema,
    }),
    /**
     * The glow of bare bulbs and tubes (one mesh per POI): the lamp's colour × `intensity` (HDR:
     * blooms) × its level; a bulb's sphere, a tube along the POI's x. A lamp's light under a
     * shut door (P18.7) glows at `leakIntensity` instead.
     */
    glow: z.object({
      intensity: Positive,
      leakIntensity: Positive,
      bulbRadiusM: Positive,
      tubeLengthM: Positive,
      tubeRadiusM: Positive,
    }),
  }),
});

export type BuildingsTuning = z.output<typeof BuildingsTuningSchema>;

export const BUILDINGS_TUNING: BuildingsTuning = BuildingsTuningSchema.parse({
  nearM: 120,
  fadeM: 15,
  hysteresisM: 8,
  buildMarginM: 48,
  defaultRadiusM: 30,
  shrineLightS: 1.5,
  storyLampS: 0.6,
  budgetMs: { play: 1, loading: 12 },
  finishVerticesPerStep: 6000,
  parkDropM: 10_000,
  collidersPerStep: 40,
  sunShadowM: 40,
  leafShadowM: 10,
  leafMoverM: 1.5,
  pickupDrawM: 30,
  waitMs: { textures: 180_000, models: 180_000 },
  props: {
    mergeVerticesPerStep: 1500,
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
  interiors: {
    ambient: 0.12,
    environment: 0.12,
    fadeM: 0.6,
    insideMarginM: 0.4,
    portalM: 25,
    portalFadeM: 4,
    portalMarginM: 0.75,
    visibilityHz: 20,
    doorMatchM: 0.3,
    priority: { outside: 0.4, inside: 3, room: 6 },
    // A 6 m bulb 2.7 m up keeps ~45% on the floor below it at 3.3 m; the ground outside its walls
    // goes dark past ~1.8 m from it, not 5.4.
    bareRangeShare: 0.55,
    lamps: {
      // A 60 W incandescent (~800 lm, ~65 cd): a warm room-sized pool. 80°, not 85: a spot's
      // shadow map spans its whole cone, and at 170° its texels at a wall's foot 3 m off were
      // ~10 cm, so light leaked in a line along the outside of a lit room's walls (P10.8:
      // tan 80° is half tan 85°).
      bulb: {
        kelvin: 2700,
        tint: [1, 1, 1],
        candela: 65,
        rangeM: 6,
        angleDeg: 80,
        penumbra: 0.8,
        flicker: { depth: [0, 0.3], hz: 9 },
        shadow: true,
        glow: 'bulb',
      },
      // A 40 W cool-white tube, a touch green; it buzzes a little even when healthy.
      tube: {
        kelvin: 5000,
        tint: [0.9, 1, 0.88],
        candela: 110,
        rangeM: 7,
        angleDeg: 85,
        penumbra: 0.9,
        flicker: { depth: [0.02, 0.55], hz: 14 },
        shadow: true,
        glow: 'tube',
      },
      // A hurricane lantern's kerosene flame (~8 candlepower), wavering.
      lantern: {
        kelvin: 1900,
        tint: [1, 1, 1],
        candela: 9,
        rangeM: 4.5,
        angleDeg: 90,
        penumbra: 1,
        flicker: { depth: [0.1, 0.3], hz: 6 },
        shadow: false,
        glow: 'flame',
      },
      // A diya or wick lamp: dimmer and more restless still.
      'oil-lamp': {
        kelvin: 1850,
        tint: [1, 1, 1],
        candela: 4,
        rangeM: 4,
        angleDeg: 90,
        penumbra: 1,
        flicker: { depth: [0.15, 0.4], hz: 7 },
        shadow: false,
        glow: 'flame',
      },
    },
    glow: {
      intensity: 5,
      leakIntensity: 1.5,
      bulbRadiusM: 0.035,
      tubeLengthM: 1.2,
      tubeRadiusM: 0.016,
    },
  },
});
