import { z } from 'zod';

/**
 * Authored roadside furniture (P5.7, `content/world/roadside.ts`): signboards and parked vehicles,
 * each placed along a road (so a layout change moves them with it). The poles, wires and crash
 * barriers are placed by rules (`content/tuning/roadside.ts`).
 */

/** How a sign is painted (`game/world/sign-atlas.ts`). */
export const SIGN_KINDS = ['route', 'caution', 'welcome', 'restricted', 'shop'] as const;
export type SignKind = (typeof SIGN_KINDS)[number];

const roadPlacement = {
  /** A road id from the layout. */
  road: z.string().regex(/^road:[a-z0-9-]+$/),
  /** Metres along the road from its start; negative counts back from its end. */
  atM: z.number(),
  /** 1 right of the road's direction of travel, −1 left. */
  side: z.union([z.literal(1), z.literal(-1)]),
  /** Out from the edge of the road's shoulder. */
  offsetM: z.number(),
};

/** One painted line: Devanagari or Latin (the font covers both), relative size 0–1 of the board. */
const signLine = z.object({
  text: z.string().min(1),
  /** Share of the board's height for this line's letters. */
  size: z.number().gt(0).max(1),
});

export const SignSchema = z.object({
  id: z.string().regex(/^sign:[a-z0-9-]+$/),
  kind: z.enum(SIGN_KINDS),
  ...roadPlacement,
  /** The face looks at traffic coming along the road (`ahead`), going (`back`), or across it. */
  facing: z.enum(['ahead', 'back', 'road']),
  /** Board width and height. */
  sizeM: z.tuple([z.number().positive(), z.number().positive()]),
  /** The board's bottom edge above the ground. */
  liftM: z.number().min(0),
  posts: z.union([z.literal(0), z.literal(1), z.literal(2)]),
  /** `{km}` becomes the distance left along the road, in kilometres. */
  lines: z.array(signLine).min(1),
  /** Leans back by this many degrees (a board propped on the ground). */
  leanDeg: z.number().min(0).max(40).default(0),
});

export const VehicleSchema = z.object({
  id: z.string().regex(/^vehicle:[a-z0-9-]+$/),
  asset: z.string().regex(/^mdl\/[a-z0-9-]+-\d{2,}$/),
  ...roadPlacement,
  /** Turned from the road's direction of travel. */
  yawDeg: z.number(),
});

export const RoadsideSchema = z.object({
  signs: z.array(SignSchema),
  vehicles: z.array(VehicleSchema),
  /** What the km stones on each road count down to. */
  destinations: z.record(
    z.string().regex(/^road:[a-z0-9-]+$/),
    z.object({ hi: z.string().min(1), en: z.string().min(1) }),
  ),
});

export type SignDef = z.output<typeof SignSchema>;
export type VehicleDef = z.output<typeof VehicleSchema>;
export type RoadsideDef = z.output<typeof RoadsideSchema>;
