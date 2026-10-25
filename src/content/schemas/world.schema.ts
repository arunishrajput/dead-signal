import { z } from 'zod';
import { SURFACES } from '../world/surfaces';

/**
 * The open world's authored layout (GDD §6.1, ARCHITECTURE §10): bounds and the chunk grid, the
 * terrain recipe, POI anchors with their flattened pads, roads, the river, biome zones and scatter
 * exclusions. Meters, y up, +z north; the origin is the bazaar chowk and heights are relative to
 * it. Points are `[x, z]` unless a field says otherwise. The engine turns this into heights
 * (`game/world` maps it to the engine's terrain spec, P4.2).
 */
const Vec2 = z.tuple([z.number(), z.number()]);
const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
const Positive = z.number().positive();
const NonNegative = z.number().min(0);
const Fraction = z.number().min(0).max(1);

/**
 * Ground texture sets the terrain splats between (P4.7). Rock is not a channel: the material adds
 * it on steep slopes.
 */
export const GROUND_MATERIALS = ['grass', 'forest-floor', 'mud', 'gravel'] as const;
export type GroundMaterial = (typeof GROUND_MATERIALS)[number];

export const BIOMES = ['forest', 'meadow', 'town', 'terraces', 'scar', 'grove'] as const;
export type Biome = (typeof BIOMES)[number];

export const ROAD_KINDS = ['highway', 'service', 'drive', 'lane', 'path'] as const;
export type RoadKind = (typeof ROAD_KINDS)[number];

const GroundMaterialSchema = z.enum(GROUND_MATERIALS);
const BiomeSchema = z.enum(BIOMES);

/** A blend of ground materials; missing ones are 0. Normalized by the generator. */
const GroundMixSchema = z
  .partialRecord(GroundMaterialSchema, Fraction)
  .refine((mix) => Object.values(mix).some((w) => w > 0), 'a ground mix needs a non-zero weight');

/** One fbm layer. */
const NoiseLayerSchema = z.object({
  amplitudeM: NonNegative,
  /** Size of the largest features (1 / the first octave's frequency). */
  wavelengthM: Positive,
  octaves: z.number().int().min(1).max(8),
  gain: Fraction.default(0.5),
  lacunarity: z.number().min(1).max(4).default(2),
});

const TerrainRecipeSchema = z.object({
  /** This point's natural height (before pads, roads and the river) is shifted to 0. */
  datum: Vec2,
  /**
   * The mountains ringing the valley: a superellipse (|x|^p + |z|^p = r^p, squarer as p grows)
   * centred on `center`, flat inside `innerRadiusM`, at full rim height from `outerRadiusM`.
   */
  bowl: z.object({
    center: Vec2,
    exponent: z.number().min(2).max(8),
    innerRadiusM: Positive,
    outerRadiusM: Positive,
    /** Rim height by compass direction, N first, clockwise: N, NE, E, SE, S, SW, W, NW. */
    rimHeightsM: z.tuple([
      NonNegative,
      NonNegative,
      NonNegative,
      NonNegative,
      NonNegative,
      NonNegative,
      NonNegative,
      NonNegative,
    ]),
    /** Hollows in the valley floor fill up to this height: flat, alluvial ground. */
    floorM: z.number(),
  }),
  /** Rolling hills over the whole map. */
  hills: NoiseLayerSchema,
  /** Ridged noise on the rim slopes (scaled by the rim mask, so the floor stays calm). */
  mountains: NoiseLayerSchema,
  /** Small bumps everywhere. */
  detail: NoiseLayerSchema,
  /** Domain warp that bends the hills and mountains (not the authored features). */
  warp: z.object({ amplitudeM: NonNegative, wavelengthM: Positive }),
  /** Where the hills and mountains are damped to `keep` of their height (passes, town sites). */
  calm: z.array(z.object({ center: Vec2, radiusM: Positive, blendM: Positive, keep: Fraction })),
  /** Road cuttings and embankments: steepest slope (rise per m), and how far they may reach. */
  embankment: z.object({ slope: Positive, maxM: Positive }),
});

/** A crest line the terrain rises to (smooth max): the relay ridge, the haveli spur. */
const RidgeSchema = z.object({
  id: z.string().regex(/^ridge:[a-z0-9-]+$/),
  points: z.array(Vec2).min(2),
  crestM: z.number(),
  /** Distance from the crest at which the ridge has fallen back to the surrounding ground. */
  halfWidthM: Positive,
});

const PoiSchema = z.object({
  id: z.string().regex(/^poi:[a-z0-9-]+$/),
  /** Developer-facing name (map labels for players go through the strings table). */
  name: z.string().min(1),
  position: Vec2,
  yawDeg: z.number().default(0),
  /**
   * A flattened ground pad for the POI's buildings. Pads apply in list order, so a later (smaller)
   * pad inside an earlier one keeps its own height. Omitted: the terrain is left alone.
   */
  pad: z
    .object({
      /** Omitted: the natural ground's height at the POI (P4.2 tunes the landscape around it). */
      heightM: z.number().optional(),
      radiusM: Positive,
      /** Width of the smooth ring from the pad back to the natural ground. */
      blendM: Positive,
      ground: GroundMixSchema,
    })
    .optional(),
});

const PoiIdSchema = z.string().regex(/^poi:[a-z0-9-]+$/);

const RoadSchema = z.object({
  id: z.string().regex(/^road:[a-z0-9-]+$/),
  kind: z.enum(ROAD_KINDS),
  widthM: Positive,
  /** Graded verge each side of the carriageway, blending back to the natural ground. */
  shoulderM: Positive,
  /** Length of the moving average that evens out the road's grade along the ground. */
  gradeSmoothingM: Positive.default(60),
  /** Steepest grade the road is held to (rise per meter), cutting and filling as needed. */
  maxGrade: Positive,
  /**
   * Control points of a centripetal Catmull-Rom spline through them, `[x, z]` or `[x, z, y]`.
   * A point without y follows the smoothed natural ground, or the pad it sits on (P4.2).
   */
  points: z.array(z.union([Vec2, Vec3])).min(2),
  /** POIs at the ends, for checks and later navigation. */
  from: PoiIdSchema.optional(),
  to: PoiIdSchema.optional(),
});

const RiverSchema = z.object({
  id: z.string().regex(/^river:[a-z0-9-]+$/),
  name: z.string().min(1),
  /** `[x, z, bedHeightM]` from upstream to downstream; bed heights must not rise downstream. */
  points: z.array(Vec3).min(2),
  /** The bed also stays at least this far below the lowest ground beside the river. */
  depthM: Positive,
  /** Flat bed (water) width. */
  widthM: Positive,
  /** Mud band each side of the water. */
  bankM: Positive,
  /** Rise of the valley walls per meter away from the bed at the water's edge (1 = 45°). */
  wallSlope: Positive,
  /** Extra rise per meter, per meter: the walls steepen into a gorge with distance. */
  wallCurve: NonNegative,
  /** Rock relief on the walls, from the mountain noise. */
  wallRoughnessM: NonNegative,
});

const BiomeZoneSchema = z.object({
  biome: BiomeSchema,
  center: Vec2,
  radiusM: Positive,
  blendM: Positive,
  /** Terraces only: the height of one step. */
  stepM: Positive.optional(),
  /** Terraces only: the fraction of each step taken by its riser (the rest is flat). */
  riserFraction: z.number().gt(0).lt(1).default(0.3),
});

const ExclusionSchema = z.object({
  center: Vec2,
  radiusM: Positive,
  /** Why nothing grows or stands here. */
  reason: z.string().min(1),
});

export const WorldLayoutSchema = z
  .object({
    id: z.string().regex(/^world:[a-z0-9-]+$/),
    /** Root seed for every procedural choice in the world (`?seed=` overrides it). */
    seed: z.number().int().min(0).max(0xffff_ffff),
    /** The world square is ±this; the chunk grid covers it exactly. */
    halfExtentM: Positive,
    /** Where the player can go (P4.8 holds them inside). */
    playableHalfExtentM: Positive,
    chunkSizeM: Positive,
    terrain: TerrainRecipeSchema,
    ridges: z.array(RidgeSchema),
    pois: z.array(PoiSchema).min(1),
    roads: z.array(RoadSchema),
    river: RiverSchema,
    biomes: z.object({
      /** Where no zone applies. */
      default: BiomeSchema,
      zones: z.array(BiomeZoneSchema),
      /** Each biome's ground blend. */
      ground: z.record(BiomeSchema, GroundMixSchema),
    }),
    /** Ground on road verges and on the river's banks. */
    shoulderGround: GroundMixSchema,
    bankGround: GroundMixSchema,
    /** What footsteps hear on the terrain: the dominant ground material, or rock on steep slopes. */
    surfaces: z.object({
      ground: z.record(GroundMaterialSchema, z.enum(SURFACES)),
      rock: z.enum(SURFACES),
    }),
    /** Extra places scatter (P5) leaves empty; pads, roads and the river are excluded anyway. */
    exclusions: z.array(ExclusionSchema),
    /** Where a new game puts the player. */
    spawn: z.object({ poi: PoiIdSchema, yawDeg: z.number() }),
  })
  .superRefine((world, ctx) => {
    const issue = (message: string, path: (string | number)[]): void => {
      ctx.addIssue({ code: 'custom', message, path });
    };
    const chunks = (2 * world.halfExtentM) / world.chunkSizeM;
    if (!Number.isInteger(chunks))
      issue('the chunk size must divide the world size', ['chunkSizeM']);
    if (world.playableHalfExtentM >= world.halfExtentM)
      issue('the playable area must sit inside the world', ['playableHalfExtentM']);
    const { bowl } = world.terrain;
    if (bowl.outerRadiusM <= bowl.innerRadiusM)
      issue('the bowl rim must end outside where it starts', ['terrain', 'bowl']);

    const inPlayable = ([x, z]: readonly [number, number]): boolean =>
      Math.abs(x) <= world.playableHalfExtentM && Math.abs(z) <= world.playableHalfExtentM;
    const poiIds = new Set<string>();
    world.pois.forEach((poi, i) => {
      if (poiIds.has(poi.id)) issue(`duplicate POI id ${poi.id}`, ['pois', i, 'id']);
      poiIds.add(poi.id);
      if (!inPlayable(poi.position)) issue(`${poi.id} is outside the playable area`, ['pois', i]);
    });
    const unique = (ids: readonly string[], path: string): void => {
      const seen = new Set<string>();
      ids.forEach((id, i) => {
        if (seen.has(id)) issue(`duplicate id ${id}`, [path, i, 'id']);
        seen.add(id);
      });
    };
    unique(
      world.roads.map((r) => r.id),
      'roads',
    );
    unique(
      world.ridges.map((r) => r.id),
      'ridges',
    );
    world.roads.forEach((road, i) => {
      for (const end of ['from', 'to'] as const) {
        const id = road[end];
        if (id !== undefined && !poiIds.has(id)) issue(`unknown POI ${id}`, ['roads', i, end]);
      }
    });
    if (!poiIds.has(world.spawn.poi)) issue(`unknown POI ${world.spawn.poi}`, ['spawn', 'poi']);
    world.river.points.forEach((p, i) => {
      const prev = world.river.points[i - 1];
      if (prev && p[2] > prev[2]) issue('the river bed rises downstream', ['river', 'points', i]);
    });
    world.biomes.zones.forEach((zone, i) => {
      if ((zone.biome === 'terraces') !== (zone.stepM !== undefined))
        issue('terraces, and only terraces, have a step height', ['biomes', 'zones', i, 'stepM']);
    });
  });

export type WorldLayout = z.output<typeof WorldLayoutSchema>;
export type PoiDef = WorldLayout['pois'][number];
export type RoadDef = WorldLayout['roads'][number];
export type RiverDef = WorldLayout['river'];
export type RidgeDef = WorldLayout['ridges'][number];
export type BiomeZoneDef = WorldLayout['biomes']['zones'][number];
export type GroundMix = Partial<Record<GroundMaterial, number>>;
export type NoiseLayerDef = WorldLayout['terrain']['hills'];
