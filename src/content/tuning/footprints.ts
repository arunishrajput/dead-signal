import type { QualityTier } from '@engine/render/quality';
import type { SurfaceId } from '../world/surfaces';

/**
 * How strongly a surface takes a print (0–1) at the ground's wetness `w` (the weather's, 0–1):
 * `dry` + (`wet` − `dry`) × smoothstep(`from`, `full`, w). Mud holds a print even dry (it never
 * dries out in the monsoon); forest floor, grass and gravel need water.
 */
export type FootprintSurfaceRule = {
  readonly dry: number;
  readonly from: number;
  readonly full: number;
  readonly wet: number;
};

/** A circle of the foot's outline, in foot lengths: centre (x across, y heel → toe) and radius. */
export type FootCircle = readonly [x: number, y: number, r: number];
/** A capsule (a segment swept by a radius), in foot lengths. */
export type FootCapsule = readonly [ax: number, ay: number, bx: number, by: number, r: number];

/**
 * The Chudail's backward footprints (P13.8, GDD §8.1 "Tell"; `game/ai/footprints/`). Lengths in
 * metres, times in seconds of sim time (it stops while paused).
 */
export type FootprintsTuning = {
  /** The most prints that exist at once (the oldest is overwritten), per quality tier. */
  readonly capByTier: Readonly<Record<QualityTier, number>>;
  /**
   * One print per step of travelled distance (alternating feet): `baseM` + `perMps` × her speed,
   * clamped to [`minM`, `maxM`] (a walk at 1.4 m/s steps ~0.74 m; a chase at 5.8 m/s ~1.5 m).
   */
  readonly step: {
    readonly baseM: number;
    readonly perMps: number;
    readonly minM: number;
    readonly maxM: number;
  };
  /** Each foot lands this far left or right of her line of travel. */
  readonly lateralM: number;
  /** After she starts walking (or comes near), the first print comes after this distance. */
  readonly firstStepM: number;
  /** A jump longer than this in one frame (a spawn, a teleport) restarts her walk: no prints. */
  readonly teleportM: number;
  /**
   * The crawl (her brief all-fours bursts) leaves no prints: hands and knees smear the ground
   * rather than print it, so the trail breaks and picks up where she stands again.
   */
  readonly crawlPrints: boolean;
  /** A print fades in over `inS`, holds `holdS`, then fades out over `outS` (linear ramps). */
  readonly fade: { readonly inS: number; readonly holdS: number; readonly outS: number };
  /** Surfaces that take a print (any other never does: asphalt, stone, wood, puddles…). */
  readonly surfaces: Partial<Readonly<Record<SurfaceId, FootprintSurfaceRule>>>;
  /** A print weaker than this isn't laid (counted as refused: too dry). */
  readonly minStrength: number;
  /** The ground probe: a ray from `upM` above her feet down to `downM` below them. */
  readonly probe: { readonly upM: number; readonly downM: number };
  /** Debug lines (`__DS__.footprints.trail`) step as if she walked at this speed, m/s. */
  readonly debugSpeedMps: number;
  /** The look (`footprint-material.ts`). */
  readonly look: {
    /** The foot, heel to toe tip. */
    readonly footM: number;
    /** The quad round it, in foot lengths (room for the squeezed-up rim). */
    readonly quadWidth: number;
    readonly quadLength: number;
    /** Lifted off the ground along its normal (plus a polygon offset), so it never z-fights. */
    readonly liftM: number;
    readonly polygonOffsetUnits: number;
    /** Inside the print: wet, dark, glossy; its rim: a lighter ridge of pushed-up ground. */
    readonly color: string;
    readonly rimColor: string;
    /** Opacity of the print and its rim at full strength (alpha over the ground). */
    readonly opacity: number;
    readonly rimOpacity: number;
    readonly roughness: number;
    readonly rimRoughness: number;
    /** The rim's width and the edge's softness, foot lengths. */
    readonly rimWidth: number;
    readonly edgeSoftness: number;
    /** Smooth union of the sole's parts, foot lengths. */
    readonly blend: number;
    /** Toes press shallower than heel and ball (0–1 of the full depth). */
    readonly toeDepth: number;
    /** How deep the print is pressed, m (its walls' slope for the lighting: no geometry moves). */
    readonly depthM: number;
    /** The edge's wobble (foot lengths) and its frequency (waves per foot length). */
    readonly breakup: number;
    readonly breakupScale: number;
  };
  /**
   * The left foot, toes along +y, the big toe on the inside (+x); the right foot is its mirror.
   * Foot lengths, heel at y ≈ −0.5, toe tips at y ≈ +0.5.
   */
  readonly shape: {
    readonly heel: FootCircle;
    readonly ball: FootCapsule;
    /** The outer edge of the sole between heel and ball (the arch lifts the inside off the ground). */
    readonly arch: FootCapsule;
    /** Big toe first. */
    readonly toes: readonly FootCircle[];
  };
};

export const FOOTPRINTS_TUNING: FootprintsTuning = {
  capByTier: { low: 48, medium: 96, high: 160, ultra: 256 },
  step: { baseM: 0.5, perMps: 0.17, minM: 0.55, maxM: 1.5 },
  lateralM: 0.09,
  firstStepM: 0.35,
  teleportM: 3,
  crawlPrints: false,
  fade: { inS: 0.5, holdS: 150, outS: 90 },
  surfaces: {
    mud: { dry: 0.55, from: 0, full: 0.4, wet: 1 },
    dirt: { dry: 0, from: 0.25, full: 0.6, wet: 0.85 },
    grass: { dry: 0, from: 0.35, full: 0.75, wet: 0.6 },
    gravel: { dry: 0, from: 0.45, full: 0.85, wet: 0.45 },
  },
  minStrength: 0.12,
  probe: { upM: 0.6, downM: 1.2 },
  debugSpeedMps: 1.4,
  look: {
    footM: 0.29,
    quadWidth: 0.62,
    quadLength: 1.2,
    liftM: 0.004,
    polygonOffsetUnits: -4,
    color: '#0e0a07',
    rimColor: '#5a4836',
    opacity: 0.95,
    rimOpacity: 0.4,
    roughness: 0.06,
    rimRoughness: 0.6,
    rimWidth: 0.05,
    edgeSoftness: 0.018,
    blend: 0.06,
    toeDepth: 0.75,
    depthM: 0.015,
    breakup: 0.018,
    breakupScale: 23,
  },
  shape: {
    heel: [0, -0.39, 0.12],
    ball: [-0.12, 0.16, 0.12, 0.22, 0.12],
    arch: [-0.04, -0.36, -0.08, 0.12, 0.075],
    toes: [
      [0.125, 0.44, 0.072],
      [0.035, 0.425, 0.05],
      [-0.04, 0.405, 0.045],
      [-0.105, 0.37, 0.04],
      [-0.175, 0.33, 0.035],
    ],
  },
};
