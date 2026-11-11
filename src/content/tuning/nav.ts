import { z } from 'zod';

/**
 * The navmesh (P13.1, ADR-0007, ARCHITECTURE §15): the agent it is built for, the voxels, the
 * tiles streamed round the player, the queries' reach, the doors' links and the debug draw.
 * Lengths in metres. The agent is a creature the player's size (the Chudail, GDD §8): the
 * player's capsule is 0.35 m round, its climb limit 46° (ARCHITECTURE §12).
 */
const Positive = z.number().positive();
const NonNegative = z.number().nonnegative();
const Color = z.string().regex(/^#[0-9a-f]{6}$/i);

export const NavTuningSchema = z.object({
  agent: z.object({
    radiusM: Positive,
    heightM: Positive,
    /** The highest ledge it steps up or down. */
    climbM: Positive,
    maxSlopeDeg: z.number().positive().max(89),
  }),
  /** Voxel size across and up: ~radius / 1.4 and ~climb / 4 (navcat's README heuristics). */
  voxel: z.object({ cellSizeM: Positive, cellHeightM: Positive }),
  /** A tile reads this many voxels past its edges beyond the agent's radius (Recast: 3). */
  borderExtraVoxels: z.number().int().nonnegative(),
  /** Regions under `minArea` voxels are dropped, under `mergeArea` merged into a neighbour. */
  regions: z.object({ minArea: z.number().int().nonnegative(), mergeArea: z.number().int() }),
  polys: z.object({
    /** How far a simplified contour may stray from the voxels, in voxels. */
    maxSimplificationError: Positive,
    maxEdgeLengthM: Positive,
    maxVerticesPerPoly: z.number().int().min(3).max(6),
  }),
  /** The detail mesh's height samples (ADR-0007's benchmark: 1.5 m) and allowed error. */
  detail: z.object({ sampleDistanceM: NonNegative, sampleMaxErrorM: Positive }),
  /** Capsules, cylinders and balls are prisms of this many sides (their fill stays round). */
  prismSides: z.number().int().min(3),
  /**
   * Test levels' tile grid; the open world uses its own chunks (64 m from −1024 m, ARCHITECTURE
   * §10.2), so a level's tiles line up with the world's.
   */
  levelGrid: z.object({ originM: z.number(), tileSizeM: Positive }),
  stream: z.object({
    /**
     * Tiles within this of the player (to the tile's nearest point) are built; never beyond the
     * terrain's collider radius (128 m, `TERRAIN_TUNING.streaming.colliderM`): a tile needs its
     * collision geometry.
     */
    buildRadiusM: Positive,
    /** Dropped this far past the build radius (like the terrain's collider hysteresis). */
    hysteresisM: NonNegative,
    /** The ring of wanted tiles is refreshed this often. */
    ringHz: Positive,
    /**
     * Physics steps a tile's geometry must have been in place before it is read: Rapier's AABB
     * query sees new or moved colliders only after a step (checked in P13.1).
     */
    settleSteps: z.number().int().min(1),
    /** Main-thread nav work per frame (gathering, unpacking, adding tiles), ms. */
    budgetMs: Positive,
    /**
     * Steps aim this much short of the budget: browsers coarsen `performance.now()` to 0.1 ms
     * without cross-origin isolation, so a step's measured end can be that late.
     */
    slackMs: NonNegative,
    /** Colliders read for a tile lie within this height range (parked ones wait 10 km below). */
    minY: z.number(),
    maxY: z.number(),
  }),
  query: z.object({
    /** Queries look this far across for the mesh by default, and this far up and down. */
    searchM: Positive,
    searchHeightM: Positive,
    maxPathPoints: z.number().int().min(2),
  }),
  doors: z.object({
    /**
     * A door's link runs from this far outside its doorway to this far inside, or from the first
     * walkable point up to `maxReachM` on each side (looked for every `probeStepM`). The cap stays
     * inside the smallest enterable room (the dhaba's PCO booth: 1.77 m inside, all counter and
     * eroded floor, so no link): further, an end could land behind the room's back wall.
     */
    reachM: Positive,
    maxReachM: Positive,
    probeStepM: Positive,
    /** How far from a link's end a polygon may be. */
    radiusM: Positive,
    /** A closed leaf blocks its doorway in the mesh, this thick: the link is the only way. */
    thicknessM: Positive,
    /** Links follow the doors' locks this often. */
    hz: Positive,
  }),
  /**
   * Scattered trees and rocks as obstacles (trunk colliders only exist near the player): the
   * share of each chunk's instances drawn on a tier (`WorldTrees`/`WorldUndergrowth`: 0.5 + 0.5 ×
   * the tier's vegetation density) and the trunks' depth into the ground (`scatter-colliders.ts`).
   */
  scatter: z.object({ densityBase: z.number().min(0).max(1), sinkM: NonNegative }),
  debug: z.object({
    /** The mesh is drawn within this of the player, refreshed this often, lifted this much. */
    radiusM: Positive,
    hz: Positive,
    liftM: NonNegative,
    edge: Color,
    border: Color,
    link: Color,
    path: Color,
  }),
});
export type NavTuning = z.infer<typeof NavTuningSchema>;

export const NAV_TUNING: NavTuning = NavTuningSchema.parse({
  agent: { radiusM: 0.35, heightM: 1.8, climbM: 0.4, maxSlopeDeg: 46 },
  voxel: { cellSizeM: 0.25, cellHeightM: 0.1 },
  borderExtraVoxels: 3,
  regions: { minArea: 8, mergeArea: 20 },
  polys: { maxSimplificationError: 1.3, maxEdgeLengthM: 6, maxVerticesPerPoly: 6 },
  detail: { sampleDistanceM: 1.5, sampleMaxErrorM: 0.1 },
  prismSides: 8,
  levelGrid: { originM: -1024, tileSizeM: 64 },
  stream: {
    buildRadiusM: 96,
    hysteresisM: 32,
    ringHz: 4,
    settleSteps: 2,
    budgetMs: 0.5,
    slackMs: 0.1,
    minY: -1000,
    maxY: 3000,
  },
  query: { searchM: 2, searchHeightM: 3, maxPathPoints: 64 },
  doors: { reachM: 0.6, maxReachM: 1.5, probeStepM: 0.25, radiusM: 0.5, thicknessM: 0.1, hz: 2 },
  scatter: { densityBase: 0.5, sinkM: 0.3 },
  debug: {
    radiusM: 48,
    hz: 5,
    liftM: 0.08,
    edge: '#3fd0ff',
    border: '#ff5c8a',
    link: '#ffd23f',
    path: '#7dff6a',
  },
});
