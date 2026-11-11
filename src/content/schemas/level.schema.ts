import { z } from 'zod';
import { SURFACES } from '../world/surfaces';

/**
 * Hand-built test levels (`?level=<id>`): static solids, dynamic crates, lighting and named
 * markers. The open world (P4) streams chunks instead; levels stay for tests and greyboxing.
 * Units are meters and degrees; y is up and a yaw of 0 faces −z.
 */
const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
const Color = z.string().regex(/^#[0-9a-f]{6}$/i, '#rrggbb');
const Surface = z.enum(SURFACES);
const Positive = z.number().positive();

const BoxSchema = z.object({
  kind: z.literal('box'),
  center: Vec3,
  size: z.tuple([Positive, Positive, Positive]),
  yawDeg: z.number().default(0),
  surface: Surface,
});

/** A wedge rising from its bottom edge at `start` (centre, on the ground) along its forward. */
const RampSchema = z.object({
  kind: z.literal('ramp'),
  start: Vec3,
  yawDeg: z.number().default(0),
  angleDeg: z.number().gt(0).lt(90),
  rise: Positive,
  width: Positive,
  /** A flat platform at full height after the slope, this deep. */
  landing: z.number().min(0).default(0),
  surface: Surface,
});

/** Solid steps from `start` (bottom-front centre) along the forward, then a landing. */
const StairsSchema = z.object({
  kind: z.literal('stairs'),
  start: Vec3,
  yawDeg: z.number().default(0),
  stepRise: Positive,
  stepRun: Positive,
  steps: z.number().int().positive(),
  width: Positive,
  landing: z.number().min(0).default(0),
  surface: Surface,
});

/** Smooth hills, zero at the edges so they meet the ground flush. */
const HillsSchema = z.object({
  kind: z.literal('hills'),
  center: Vec3,
  size: z.tuple([Positive, Positive]),
  cells: z.tuple([z.number().int().positive(), z.number().int().positive()]),
  amplitude: Positive,
  surface: Surface,
});

const SolidSchema = z.discriminatedUnion('kind', [
  BoxSchema,
  RampSchema,
  StairsSchema,
  HillsSchema,
]);

const CrateSchema = z.object({ center: Vec3, size: Positive, yawDeg: z.number().default(0) });

const MaterialSchema = z.object({
  color: Color,
  roughness: z.number().min(0).max(1),
  metalness: z.number().min(0).max(1).default(0),
});

export const LevelSchema = z.object({
  id: z.string().regex(/^level:[a-z0-9-]+$/),
  /**
   * A built-in exhibit the level shows: every registry asset or the TSL material balls (P3), the
   * building kit (P10.1), the Chudail walking a loop (P13.5).
   */
  showcase: z.enum(['assets', 'materials', 'kit', 'creature']).optional(),
  /** A scripted sequence the game runs in this level (P8.6: the Atmospheric Walk slice). */
  script: z.enum(['script:atmospheric-walk']).optional(),
  /**
   * An open-world layout (`content/world/worlds.ts`) streamed as terrain chunks (P4). The game
   * places the spawn and one marker per POI on the terrain, replacing the level's own.
   */
  world: z
    .string()
    .regex(/^world:[a-z0-9-]+$/)
    .optional(),
  spawn: z.object({ position: Vec3, yawDeg: z.number() }),
  /** Named points for tests and debugging (feet positions). */
  markers: z.record(z.string(), Vec3),
  solids: z.array(SolidSchema),
  crates: z.array(CrateSchema).default([]),
  /** Roofed spaces it doesn't rain in (P7.4): world boxes, the roof at `max.y`. */
  shelters: z.array(z.object({ min: Vec3, max: Vec3 })).default([]),
  /** Greybox look per surface. */
  palette: z.record(Surface, MaterialSchema),
  lighting: z.object({
    background: Color,
    ambient: z.object({ color: Color, intensity: z.number().min(0) }),
    moon: z.object({
      color: Color,
      intensity: z.number().min(0),
      /** Where the light comes from; it shines toward the origin. */
      position: Vec3,
      /** Half-size of the square the shadow map covers, centred on the origin. */
      shadowHalfExtentM: Positive,
    }),
  }),
});

export type LevelDef = z.output<typeof LevelSchema>;
export type SolidDef = LevelDef['solids'][number];
export type BoxDef = Extract<SolidDef, { kind: 'box' }>;
export type RampDef = Extract<SolidDef, { kind: 'ramp' }>;
export type StairsDef = Extract<SolidDef, { kind: 'stairs' }>;
export type HillsDef = Extract<SolidDef, { kind: 'hills' }>;
export type CrateDef = LevelDef['crates'][number];
export type Vec3Tuple = z.output<typeof Vec3>;
