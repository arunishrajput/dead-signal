import { z } from 'zod';
import { SURFACES } from '../world/surfaces';

/**
 * The modular building kit (P10.1, ARCHITECTURE §10.4; GDD §6.2, §13): its dimensions on the 1 m
 * grid, the lime-wash palette, the look of each surface slot (texture, weathering, wetness), and
 * the plain-data piece specs that `game/buildings/kit.ts` turns into geometry. P10.2's prefabs
 * embed {@link KitPieceSpecSchema}. Units are metres and degrees.
 */

/** Surface slots: every kit piece draws into these, and every slot is one batched draw. */
export const KIT_SLOTS = [
  'paint',
  'masonry',
  'concrete',
  'wood',
  'metal',
  'tin',
  'slate',
  /** Dry-stone walls (P18.7: the haveli's ground storeys, the baoli), not slate roofs' tiles. */
  'stone',
  'glass',
] as const;
export type KitSlot = (typeof KIT_SLOTS)[number];

const Slot = z.enum(KIT_SLOTS);
const Color = z.string().regex(/^#[0-9a-f]{6}$/i, '#rrggbb');
const Positive = z.number().positive();
const NonNegative = z.number().min(0);
const Fraction = z.number().min(0).max(1);
const TextureId = z.string().regex(/^tex\/[a-z0-9-]+-\d{2,}$/);

// ── Piece specs ────────────────────────────────────────────────────────────────────────────

/** A hole cut in a wall, with what fills its edges. */
export const OpeningSpecSchema = z.object({
  kind: z.enum(['door', 'window', 'shopfront']),
  /** The opening's left edge along the wall, from the wall's start (x = 0). */
  x: NonNegative,
  width: Positive,
  /** Default: the kind's (`dims.door`, `dims.window`, `dims.shopfront`). */
  height: Positive.optional(),
  /** Bottom edge above the wall's foot. Default: 0 for doors and shopfronts, `dims.window.sill`. */
  sill: NonNegative.optional(),
  /** Vertical iron bars (windows). */
  bars: z.boolean().optional(),
  /** Two wooden leaves: folded flat against the outside wall, closed in the frame, or none. */
  shutters: z.enum(['open', 'closed', 'none']).optional(),
  /** A dim pane in the frame (windows; default true). */
  glass: z.boolean().optional(),
  /** A wooden frame (doors and windows; default true). */
  frame: z.boolean().optional(),
});
export type OpeningSpec = z.input<typeof OpeningSpecSchema>;

const WallSpec = z.object({
  kind: z.literal('wall'),
  width: Positive,
  /** Default `dims.storeyM`. */
  height: Positive.optional(),
  /** Default `dims.wallM`. */
  thickness: Positive.optional(),
  openings: z.array(OpeningSpecSchema).readonly().optional(),
  /** A stone band at the foot of the outside face (ground-floor walls). */
  plinth: z.boolean().optional(),
  /**
   * Lengthens (or with a negative value shortens) the wall past x = 0 / x = width. At a corner,
   * one wall extends by half the thickness and the other shortens by as much, so faces meet.
   */
  extendStart: z.number().optional(),
  extendEnd: z.number().optional(),
  /** Slot of the outside face (−z). Default `paint`. */
  outside: Slot.optional(),
  /** Slot of the inside face (+z). Default `paint` (a tin shack's single skin: `tin`). */
  inside: Slot.optional(),
});

const SlabSpec = z.object({
  kind: z.literal('slab'),
  width: Positive,
  depth: Positive,
  /** Default `dims.slabM`. The slab's top is at y = 0. */
  thickness: Positive.optional(),
  /** Default `concrete`. */
  top: Slot.optional(),
  /** The ceiling below. Default `paint`. */
  bottom: Slot.optional(),
  /** The top is out in the weather (a terrace, a yard). Default false. */
  outdoor: z.boolean().optional(),
});

const StairsSpec = z.object({
  kind: z.literal('stairs'),
  width: Positive,
  rise: Positive,
  run: Positive,
  /** Default: `rise / dims.stairs.riserM`, rounded. */
  steps: z.number().int().positive().optional(),
  /** Default `concrete`. */
  slot: Slot.optional(),
  outdoor: z.boolean().optional(),
});

const RoofSpec = z.object({
  kind: z.literal('roof'),
  style: z.enum(['slate', 'tin', 'rcc']),
  /** Default: `flat` for RCC, else `gable`. */
  shape: z.enum(['gable', 'lean-to', 'flat']).optional(),
  width: Positive,
  depth: Positive,
  /** Default: the style's (`dims.roof`). */
  pitchDeg: z.number().gt(0).lt(60).optional(),
  /** Eaves and verge overhang past the footprint. Default `dims.roof.overhangM`. */
  overhang: NonNegative.optional(),
  /** RCC: the parapet's height above the slab (0: none). Default `dims.parapet.heightM`. */
  parapet: NonNegative.optional(),
  /**
   * Pitched roofs: the slot that fills the gable (or lean-to) ends of the walls below, or `none`.
   * Default `paint`.
   */
  infill: z.union([Slot, z.literal('none')]).optional(),
  /** Thickness of the walls below (infill, parapet). Default `dims.wallM`. */
  wall: Positive.optional(),
});

const BalconySpec = z.object({
  kind: z.literal('balcony'),
  width: Positive,
  depth: Positive,
  railing: z.enum(['metal', 'wood']).optional(),
});

const ShutterSpec = z.object({
  kind: z.literal('shutter'),
  width: Positive,
  height: Positive,
  /** 0 closed … 1 rolled up. Default 0. */
  open: Fraction.optional(),
});

const PillarSpec = z.object({
  kind: z.literal('pillar'),
  height: Positive,
  /** Side of the square shaft. Default `dims.pillar.sizeM`. */
  size: Positive.optional(),
  /** Default `paint`. */
  slot: Slot.optional(),
});

const AwningSpec = z.object({
  kind: z.literal('awning'),
  width: Positive,
  depth: Positive,
});

/** One kit piece as plain data (`buildKitPiece` in `game/buildings/kit.ts`). */
export const KitPieceSpecSchema = z.discriminatedUnion('kind', [
  WallSpec,
  SlabSpec,
  StairsSpec,
  RoofSpec,
  BalconySpec,
  ShutterSpec,
  PillarSpec,
  AwningSpec,
]);
export type KitPieceSpec = z.input<typeof KitPieceSpecSchema>;
export type KitPieceKind = KitPieceSpec['kind'];

// ── Dimensions ─────────────────────────────────────────────────────────────────────────────

const Size = z.object({ width: Positive, height: Positive });

export const KitDimsSchema = z.object({
  storeyM: Positive,
  wallM: Positive,
  slabM: Positive,
  plinthM: Positive,
  /** How far the plinth stands proud of the outside face. */
  plinthProjectM: Positive,
  door: Size,
  window: Size.extend({ sill: NonNegative }),
  shopfront: z.object({ height: Positive }),
  /** Door and window frames: face width, depth, and how far they stand proud of the wall. */
  frame: z.object({ faceM: Positive, depthM: Positive, projectM: NonNegative }),
  /** The concrete ledge under a window: how far it projects, overhangs each side, its height. */
  sill: z.object({ projectM: Positive, overhangM: NonNegative, heightM: Positive }),
  /** The pane's depth behind the frame's front. */
  glassInsetM: Positive,
  bars: z.object({ spacingM: Positive, sizeM: Positive, rails: z.number().int().min(0) }),
  shutterLeaf: z.object({ depthM: Positive, gapM: NonNegative }),
  doorLeaf: z.object({ depthM: Positive, battenM: Positive, battens: z.number().int().min(0) }),
  roof: z.object({
    slatePitchDeg: Positive,
    tinPitchDeg: Positive,
    leanToPitchDeg: Positive,
    overhangM: NonNegative,
    slateM: Positive,
    tinM: Positive,
    /** The ridge cap's half-width along each slope. */
    ridgeM: Positive,
  }),
  parapet: z.object({
    heightM: Positive,
    thicknessM: Positive,
    /** The RCC slab's edge band past the walls' outside faces. */
    dripM: NonNegative,
  }),
  stairs: z.object({ riserM: Positive, waistM: Positive }),
  balcony: z.object({
    slabM: Positive,
    railingM: Positive,
    insetM: NonNegative,
    postM: Positive,
    railM: Positive,
    /** Post spacing along a side (at most). */
    postSpacingM: Positive,
    metal: z.object({ spacingM: Positive, barM: Positive }),
    wood: z.object({ spacingM: Positive, barM: Positive }),
  }),
  rolling: z.object({
    guideM: Positive,
    guideDepthM: Positive,
    housingM: Positive,
    housingDepthM: Positive,
    bottomBarM: Positive,
  }),
  pillar: z.object({ sizeM: Positive, baseM: Positive, bevelM: NonNegative }),
  awning: z.object({ rootM: Positive, edgeM: Positive }),
  /** Exposure (0 indoors … 1 outdoors) of the in-between faces. */
  exposure: z.object({
    /** Reveals of openings, wall ends, frames' inner faces. */
    reveal: Fraction,
    /** Undersides of eaves, balconies and sunshades. */
    soffit: Fraction,
  }),
});
export type KitDims = z.output<typeof KitDimsSchema>;

// ── Looks ──────────────────────────────────────────────────────────────────────────────────

/** Water: porosity 0 (metal, glass) … 1; `film` caps the shine (ARCHITECTURE §9.1 wetness). */
const Wet = z.object({ porosity: Fraction, film: Fraction.optional() });

/** Dirt patches, splash-back rising `groundM` from the ground, rain streaks on outside walls. */
const Grime = z.object({
  amount: Fraction,
  color: Color,
  scaleM: Positive,
  groundM: Positive,
  /** Strength of the streaks (× exposure). */
  streaks: Fraction,
});

/** Moss on up-facing outside faces (× exposure). */
const Moss = z.object({
  coverage: Fraction,
  upBias: NonNegative,
  scaleM: Positive,
  dark: Color,
  light: Color,
});

/** A texture-set surface: its albedo times `tint` (× `gain`), roughness scaled by `roughness`. */
const Textured = z.object({
  texture: TextureId,
  tint: Color,
  gain: Positive,
  roughness: Positive,
  /** Normal map strength. */
  normal: NonNegative,
  grime: Grime,
  moss: Moss,
  wet: Wet,
});

export const KitLooksSchema = z.object({
  paint: Textured.extend({
    /** Flakes: their size, the lip shadow, and the most the vertex peel can take off. */
    peel: z.object({ scaleM: Positive, edgeShadow: Fraction, max: Fraction }),
    /** What shows where paint has flaked: plaster (tinted), and brick in patches. */
    under: z.object({
      plaster: Color,
      brick: TextureId,
      /** Share of the bare patches that go down to brick. */
      brickShare: Fraction,
      brickScaleM: Positive,
    }),
    /** Lime-wash is blotchy: brightness varies by this much over `scaleM`. */
    mottle: z.object({ amount: Fraction, scaleM: Positive }),
  }),
  masonry: Textured,
  concrete: Textured,
  wood: Textured,
  tin: Textured,
  slate: Textured,
  stone: Textured,
  metal: z.object({
    color: Color,
    roughness: Fraction,
    metalness: Fraction,
    rust: z.object({ coverage: Fraction, scaleM: Positive, dark: Color, light: Color }),
    grime: Grime,
    wet: Wet,
  }),
  glass: z.object({
    color: Color,
    roughness: Fraction,
    dirt: z.object({ color: Color, roughness: Fraction, coverage: Fraction, scaleM: Positive }),
    wet: Wet,
  }),
});
export type KitLooks = z.output<typeof KitLooksSchema>;

// ── The kit ────────────────────────────────────────────────────────────────────────────────

export const KitSchema = z.object({
  dims: KitDimsSchema,
  /** Lime-wash colours (GDD §13), by name. */
  palette: z.record(z.string().regex(/^[a-z][a-zA-Z]*$/), Color),
  /** Interiors are washed in this unless a paint says otherwise. */
  interior: Color,
  looks: KitLooksSchema,
  /** Footstep surface of a collider, by the slot on its top. */
  surfaces: z.record(Slot, z.enum(SURFACES)),
  /** Every piece kind and variant at its largest size (the triangle budget's test set). */
  catalogue: z.record(z.string().regex(/^[a-z0-9-]+$/), KitPieceSpecSchema),
});
export type KitDef = z.output<typeof KitSchema>;
