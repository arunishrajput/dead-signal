/**
 * The open world's grass (P5.5, `game/world/WorldGrass.tsx`): GPU blades in a ring round the
 * camera, drawn in square patches and thinning with distance; the terrain's grass texture carries
 * on beyond the ring. The tier's `vegetation.grassRadiusM` sets the ring and its
 * `vegetation.density` scales the blades.
 */
export type GrassTuning = {
  /**
   * Patches (one draw each, frustum-culled): cells of `cellM` (a power of two dividing the 64 m
   * terrain chunk), grouped 2 × 2 per level up to 2^`splitM.length` cells a side. A patch splits
   * into its four children while nearer than `splitM[level − 1]`, m: the least split any ring
   * uses, since each level bakes the blades a patch that near needs. A ring of `wide.fromM` or
   * more splits by `wide.splitM` instead (tight culling; a small ring's few large patches draw
   * blades behind the camera, but cost far fewer draws: P10.8, Low's 16 → 9 on WebGL).
   */
  readonly patch: {
    readonly cellM: number;
    readonly splitM: readonly number[];
    readonly wide?: { readonly fromM: number; readonly splitM: readonly number[] };
  };
  /** Blades per m² at full density (near the camera, density 1). */
  readonly bladesPerM2: number;
  /**
   * Full density out to `fullM`; beyond it the share of blades kept falls as
   * (fullM / d)^`falloff`, never below `min`. Kept blades widen by up to `maxWiden` (coverage).
   */
  readonly thinning: {
    readonly fullM: number;
    readonly falloff: number;
    readonly min: number;
    readonly maxWiden: number;
  };
  /** The ring fades out over this distance inside its radius. */
  readonly edgeFadeM: number;
  readonly blade: {
    readonly heightM: readonly [number, number];
    /** Width at the root at full density, m. */
    readonly widthM: number;
    /** How far the tip leans out of upright, as a fraction of the height. */
    readonly lean: number;
    /** Pushed below the ground at the root, m (hides the field's interpolation). */
    readonly sinkM: number;
  };
  /** Segments per blade: near patches curve, far ones are single triangles. */
  readonly segments: { readonly near: number; readonly far: number };
  /** Patches drawing this share of their blades or fewer use far blades. */
  readonly farBelow: number;
  /** How much each ground channel (`GROUND_MATERIALS` order) grows grass, 0–1. */
  readonly ground: readonly [number, number, number, number];
  /** Density from the grass weight: none below `from`, full at `full`. */
  readonly weight: { readonly from: number; readonly full: number };
  /**
   * Kept clear of road ribbons (their paved half-width plus the ribbon's margin) and water: grass
   * starts this far past the edge, full `fadeM` further. None grows on a POI's building
   * footprints and slabs, grown by `building` (P10.3: blades came up through ground floors).
   */
  readonly clearM: {
    readonly road: number;
    readonly water: number;
    readonly fadeM: number;
    readonly building: number;
  };
  readonly colors: {
    readonly root: string;
    readonly tip: string;
    /** Dry, yellowed blades, in patches. */
    readonly dry: string;
  };
  /**
   * Patches from a low-frequency noise of `scaleM`: heights scale between `height[0]` and
   * `height[1]` (clumps of tall grass), and the grass is dry where the noise passes `dry[0]`,
   * fully at `dry[1]` (0–1).
   */
  readonly patches: {
    readonly scaleM: number;
    readonly height: readonly [number, number];
    readonly dry: readonly [number, number];
  };
  readonly sway: { readonly amplitudeM: number; readonly hz: number };
  /** The player parts the grass: blades within `radiusM` bend away by up to `amount` (× height). */
  readonly push: { readonly radiusM: number; readonly amount: number };
  /** WebGL draws fewer blades in a smaller ring (factors on density and radius). */
  readonly webgl: { readonly density: number; readonly radius: number };
  /** Field samples refilled per frame (a teleport fills over a few frames). */
  readonly samplesPerFrame: number;
};

export const GRASS_TUNING: GrassTuning = {
  patch: { cellM: 8, splitM: [0, 16], wide: { fromM: 24, splitM: [16, 32] } },
  bladesPerM2: 48,
  thinning: { fullM: 7, falloff: 1.5, min: 0.04, maxWiden: 3 },
  edgeFadeM: 6,
  blade: { heightM: [0.2, 0.6], widthM: 0.055, lean: 0.5, sinkM: 0.03 },
  segments: { near: 3, far: 1 },
  farBelow: 0.13,
  ground: [1, 0.15, 0.35, 0.1],
  weight: { from: 0.15, full: 0.6 },
  clearM: { road: 0.3, water: 0.8, fadeM: 1, building: 0.4 },
  colors: { root: '#3a3622', tip: '#8a8a4e', dry: '#a08c5a' },
  patches: { scaleM: 6, height: [0.45, 1.5], dry: [0.55, 0.75] },
  sway: { amplitudeM: 0.12, hz: 1.3 },
  push: { radiusM: 0.9, amount: 0.8 },
  webgl: { density: 0.6, radius: 0.8 },
  samplesPerFrame: 3000,
};
