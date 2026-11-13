import { z } from 'zod';

/**
 * Where the Listeners stand (P14.6, GDD §8.4): the shades placed where they were that night, by
 * hand at the POIs and by seeded fills along the roads and on open ground. Pure data, validated
 * here; `game/ai/listeners/placement.ts` turns it into the crowd.
 */

/** Standing (feet), seated on a 0.45 m seat (a bench, a stool), lying on a charpai. */
export const LISTENER_POSES = ['stand', 'sit', 'lie'] as const;
export type ListenerPose = (typeof LISTENER_POSES)[number];

const Vec2 = z.tuple([z.number(), z.number()]);
const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
const Positive = z.number().positive();

/**
 * One shade, in its POI's frame (+x east and +z north before the POI's yaw, y over the pad):
 * `[pose, x, y, z, faceDeg]`. Where: the feet (stand), the floor under the seat's middle (sit),
 * the floor under the bed's middle (lie); `y` is that floor's height. `faceDeg` is where the body
 * faces: 0 = +z, 90 = +x (lying: toward the feet). Heads turn to the nearest radio on their own.
 */
export const ListenerPlacementSchema = z.tuple([
  z.enum(LISTENER_POSES),
  z.number(),
  z.number(),
  z.number(),
  z.number(),
]);
export type ListenerPlacement = z.output<typeof ListenerPlacementSchema>;

/** A raised floor (POI frame, axis-aligned there): moving shades walk on it, not the terrain. */
export const ListenerFloorSchema = z.object({
  x0: z.number(),
  z0: z.number(),
  x1: z.number(),
  z1: z.number(),
  y: z.number(),
});
export type ListenerFloor = z.output<typeof ListenerFloorSchema>;

export const PoiListenersSchema = z.object({
  poi: z.string().regex(/^poi:[a-z0-9-]+$/),
  /** False: they never wake, even for the broadcast (the mandir: the horror never comes in). */
  wakes: z.boolean().default(true),
  listeners: z.array(ListenerPlacementSchema),
  floors: z.array(ListenerFloorSchema).default([]),
  /** Radios the prefab doesn't have (POI frame), for the heads to turn to. */
  radios: z.array(Vec3).default([]),
});
export type PoiListeners = z.output<typeof PoiListenersSchema>;

/** A circle (world x, z) a fill keeps out of. */
const AvoidSchema = z.object({ at: Vec2, radiusM: Positive });

/**
 * Seeded standing shades on open ground (world frame): `count` tried within `radiusM` of `center`,
 * at least `spacingM` apart, facing `toward` give or take `jitterDeg`.
 */
export const AreaFillSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  center: Vec2,
  radiusM: Positive,
  count: z.number().int().min(1),
  spacingM: Positive,
  toward: Vec2,
  jitterDeg: z.number().min(0).max(180),
  avoid: z.array(AvoidSchema).default([]),
  wakes: z.boolean().default(true),
});
export type AreaFill = z.output<typeof AreaFillSchema>;

/**
 * Seeded groups standing on a road's verges (world frame) where its centreline is within
 * `radiusM` of `near`: a group every `spacingM` or so on each side, of 1–`groupMax`, beyond the
 * shoulder by `verge` [min, max] m, facing the road give or take `jitterDeg`.
 */
export const RoadFillSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  road: z.string().regex(/^road:[a-z0-9-]+$/),
  near: Vec2,
  radiusM: Positive,
  spacingM: Positive,
  groupMax: z.number().int().min(1),
  verge: z.tuple([z.number().min(0), z.number().min(0)]),
  jitterDeg: z.number().min(0).max(180),
  avoid: z.array(AvoidSchema).default([]),
  wakes: z.boolean().default(true),
});
export type RoadFill = z.output<typeof RoadFillSchema>;

export const ListenerPlacementsSchema = z.object({
  pois: z.array(PoiListenersSchema),
  areas: z.array(AreaFillSchema),
  roads: z.array(RoadFillSchema),
  /** Fills keep this far outside any prefab building's footprint. */
  footprintMarginM: z.number().min(0),
  /** Fills keep this far from a prefab's markers, and `spawnClearM` from each POI's own marker. */
  markerClearM: z.number().min(0),
  spawnClearM: z.number().min(0),
  /** Road fills skip verges more than this above or below the road (cuttings, embankments). */
  vergeMaxStepM: Positive,
});
export type ListenerPlacements = z.output<typeof ListenerPlacementsSchema>;
