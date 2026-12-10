import { z } from 'zod';
import { KIT } from '../buildings/kit';
import { SURFACES } from '../world/surfaces';
import { KIT_SLOTS, KitPieceSpecSchema, OpeningSpecSchema } from './kit.schema';
import { REVERB_SPACES } from './reverb.schema';

/**
 * POI prefabs (P10.2, ARCHITECTURE §10.4): a POI's buildings, free kit pieces, props, lights,
 * markers, hide spots, interactables, triggers, audio zones, extra colliders and (P10.6) painted
 * decals (boards, posters, calendars) as plain data.
 * `game/buildings/prefab-expand.ts` turns buildings (a footprint and storeys) into P10.1 kit
 * pieces; `prefab-builder.ts` builds and batches them a piece per frame slice.
 *
 * **Frame:** POI-local. The origin is the POI's `position` on its pad, y up, turned by the POI's
 * `yawDeg` (about +y, counter-clockwise from above, as every yaw in the game); metres, degrees.
 * A building's `position` is its footprint's (0, 0) corner, the footprint spanning x ∈ [0, w] and
 * z ∈ [0, d] (wall centrelines), its front the +z side. The wall on an edge runs from that edge's
 * start corner, walking round the footprint with the outside on the left (back: +x, right: +z,
 * front: −x, left: −z), so facing a wall from outside, x = 0 is at your right: openings, balconies
 * and stairs give `x` along it from there (the kit's wall frame).
 */

const Vec2 = z.tuple([z.number(), z.number()]);
const Vec3 = z.tuple([z.number(), z.number(), z.number()]);
const Positive = z.number().positive();
const NonNegative = z.number().min(0);
const Fraction = z.number().min(0).max(1);
const Hex = z.string().regex(/^#[0-9a-f]{6}$/i, '#rrggbb');
const Slot = z.enum(KIT_SLOTS);
/** A name local to the prefab: the part after `<kind>:` in an EntityId. */
const LocalId = z.string().regex(/^[a-z0-9-]+$/, 'lowercase letters, digits and dashes');

export type PoiId = `poi:${string}`;
export type PrefabId = `prefab:${string}`;
const PoiIdSchema = z.custom<PoiId>(
  (v) => typeof v === 'string' && /^poi:[a-z0-9-]+$/.test(v),
  'a POI id: poi:<name>',
);
const PrefabIdSchema = z.custom<PrefabId>(
  (v) => typeof v === 'string' && /^prefab:[a-z0-9-]+$/.test(v),
  'a prefab id: prefab:<name>',
);

/** A footprint's edges: front is its +z side, back −z, right +x, left −x. */
export const PREFAB_EDGES = ['back', 'right', 'front', 'left'] as const;
export type PrefabEdge = (typeof PREFAB_EDGES)[number];
const Edge = z.enum(PREFAB_EDGES);

/**
 * Sizes the expander adds round the kit's own (P10.2). Data, not tuning per POI: every prefab
 * shares them.
 */
export const PREFAB_DEFAULTS = z
  .object({
    /** A ground floor's slab top above the footprint's base: clear of the pad, a small step in. */
    groundFloorM: NonNegative,
    /** Partition walls: half a brick, plastered. */
    partitionM: Positive,
    /** An awning (`awning: true`) over an opening: its overhang each side, its gap above the
     * opening (or a rolling shutter's box), and its depth over a window or door, a shopfront. */
    awning: z.object({ sideM: NonNegative, gapM: NonNegative, depthM: Positive, shopM: Positive }),
    /** External stairs: width, and run per metre of rise when a flight doesn't say. */
    stairs: z.object({ widthM: Positive, runPerRise: Positive }),
    /** A prop's collider until its model's bounds are known (P10.3): a cube on the floor. */
    propBoxM: Positive,
    /** The POI builder's main-thread time per frame (PRD §6: streaming's hard cap). */
    buildBudgetMs: Positive,
    /**
     * Decals (P10.6, `game/world/poi-decals.ts`): paper stands `gapM` off its wall, a board is a
     * plank `boardDepthM` thick against it; each kind is painted into the atlas at `pxPerM`, the
     * atlas growing in powers of two up to `atlasMaxPx`.
     */
    decals: z.object({
      gapM: Positive,
      boardDepthM: Positive,
      pxPerM: z.object({ board: Positive, poster: Positive, calendar: Positive }),
      atlasMaxPx: z.number().int().positive(),
    }),
  })
  .parse({
    groundFloorM: 0.02,
    partitionM: 0.115,
    awning: { sideM: 0.25, gapM: 0.08, depthM: 0.5, shopM: 0.7 },
    stairs: { widthM: 1, runPerRise: 1.5 },
    propBoxM: 0.5,
    buildBudgetMs: 2,
    // Boards carry big letters; calendars' day grids and posters' credits are small print.
    decals: {
      gapM: 0.004,
      boardDepthM: 0.025,
      pxPerM: { board: 200, poster: 300, calendar: 400 },
      atlasMaxPx: 4096,
    },
  });

/**
 * The generic motifs a decal can carry (P10.6, GDD §13–14): devotional-style art without any
 * deity's likeness (a lotus, a sun, a lamp), and plain pictures for film posters and boards.
 * `game/world/poi-decals.ts` draws each with canvas paths.
 */
export const DECAL_MOTIFS = ['lotus', 'sun', 'lamp', 'moon', 'rose', 'tea'] as const;
export type DecalMotif = (typeof DECAL_MOTIFS)[number];

/** Painted surfaces on walls: shop boards, film posters, wall calendars. */
export const DECAL_KINDS = ['board', 'poster', 'calendar'] as const;
export type DecalKind = (typeof DECAL_KINDS)[number];

/** What hangs in a door opening (P10.4 hangs the leaf); `none` leaves an open doorway. */
const DoorSpecSchema = z.object({
  /** Default: generated from the building, storey, wall and the door's place on it. */
  id: LocalId.optional(),
  state: z.enum(['closed', 'open', 'locked', 'none']).default('closed'),
  /** The hinge's side as seen from outside. */
  hinge: z.enum(['left', 'right']).default('left'),
  /** How often it creaks as it opens, 0–1 (default `DOOR_TUNING.creakChance`): 1 for a door that always does. */
  creak: z.number().min(0).max(1).optional(),
});

/** A wall opening in a prefab: the kit's opening plus what the building adds on top of it. */
export const PrefabOpeningSchema = OpeningSpecSchema.extend({
  /** Doors only. Omitted: a closed door hinged on the left. */
  door: DoorSpecSchema.optional(),
  /** Shopfronts only: a rolling shutter in the opening, 0 shut … 1 rolled up. */
  rolling: Fraction.optional(),
  /** A concrete chhajja over the opening. */
  awning: z.boolean().optional(),
});

const PartitionSchema = z.object({
  /** Building-local `[x, z]` on the 1 m grid; axis-aligned, inside the footprint. */
  from: Vec2,
  to: Vec2,
  /** Default `PREFAB_DEFAULTS.partitionM`. */
  thickness: Positive.optional(),
  /** `x` from `from`, along the partition. */
  openings: z.array(PrefabOpeningSchema).default([]),
});

const StoreySchema = z.object({
  /** Floor to floor (the top storey: floor to the wall tops). Default `KIT.dims.storeyM`. */
  height: Positive.optional(),
  /** The outside walls'. Default `KIT.dims.wallM`. */
  thickness: Positive.optional(),
  openings: z.partialRecord(Edge, z.array(PrefabOpeningSchema)).default({}),
  /** A room: interior culling, ambient, shelter, reverb (P10.5). */
  enterable: z.boolean().default(false),
  /** The floor slab's top. */
  floor: z.enum(['concrete', 'wood', 'masonry']).default('concrete'),
  partitions: z.array(PartitionSchema).default([]),
  /** The room's reverb space (`content/audio/reverb.ts`). */
  reverb: z.enum(REVERB_SPACES).default('room'),
  /** A stone band at the walls' foot. Default: on the ground storey only. */
  plinth: z.boolean().optional(),
  /** The walls' face slots. Default `paint` both. */
  outside: Slot.optional(),
  inside: Slot.optional(),
});

const RoofSchema = z.object({
  style: z.enum(['slate', 'tin', 'rcc']),
  /** Default: `flat` for RCC, else `gable`. */
  shape: z.enum(['gable', 'lean-to', 'flat']).optional(),
  pitchDeg: z.number().gt(0).lt(60).optional(),
  overhangM: NonNegative.optional(),
  /**
   * A lean-to's low side; a gable's ridge runs parallel to this edge. Default `front` for a
   * lean-to (rain off the street side), `back` for a gable (ridge along the width).
   */
  eaves: Edge.optional(),
  /** Pitched roofs: what fills the walls' gable ends. Default `paint`. */
  infill: z.union([Slot, z.literal('none')]).optional(),
  /** RCC: the parapet's height (0: none). Default `KIT.dims.parapet.heightM`. */
  parapet: NonNegative.optional(),
});

const PaintSchema = z.object({
  color: Hex,
  peel: Fraction.default(0),
  /** The rooms' wash. Default `KIT.interior`. */
  inside: Hex.optional(),
});

const BalconySchema = z.object({
  /** The storey whose floor it extends (1 = the first floor). */
  storey: z.number().int().min(1),
  edge: Edge,
  x: NonNegative,
  width: Positive,
  depth: Positive,
  railing: z.enum(['metal', 'wood']).default('metal'),
});

/** An external flight against a wall's outside face, from a storey's floor to the next's. */
const StairsSchema = z.object({
  /** From this storey's floor to the next one's, or onto the roof from the top storey. */
  storey: z.number().int().min(0),
  edge: Edge,
  /** Where the foot of the flight starts along the wall. */
  x: NonNegative,
  /** The way it climbs as you face the wall from outside (left: along the wall's +x). */
  climbs: z.enum(['left', 'right']).default('left'),
  /** Default `PREFAB_DEFAULTS.stairs.widthM`. */
  width: Positive.optional(),
  /** Default: the rise × `PREFAB_DEFAULTS.stairs.runPerRise`. */
  run: Positive.optional(),
});

const BuildingSchema = z.object({
  id: LocalId,
  /** The footprint's (0, 0) corner in POI space; y is its base (the ground floor's foot). */
  position: Vec3,
  yawDeg: z.number().default(0),
  /** Whole metres along x (width) and z (depth). */
  footprint: z.tuple([z.number().int().min(1), z.number().int().min(1)]),
  /** Bottom up. */
  storeys: z.array(StoreySchema).min(1),
  roof: RoofSchema,
  paint: PaintSchema,
  balconies: z.array(BalconySchema).default([]),
  stairs: z.array(StairsSchema).default([]),
});

const BoxSchema = z.object({
  /** POI-local. */
  center: Vec3,
  half: Vec3,
  yawDeg: z.number().default(0),
});

export const PoiPrefabSchema = z
  .object({
    id: PrefabIdSchema,
    poi: PoiIdSchema,
    /**
     * Small outdoor POIs (a roadside shrine, the barricade): the shell (with the pickups outside
     * its rooms) draws only within this of the POI, m (P16: each kit slot and prop material is a
     * draw, and at 100 m a shrine is a few pixels). Default: the view distance, as every POI.
     */
    shellM: z.number().positive().optional(),
    /**
     * Small POIs: the shell and the props outside cast shadows only within this of the POI, m
     * (P16.8: a metre-tall shrine's shadow is a metre long, and each of its materials was a draw
     * in every cascade, the torch's and a lamp's, six on High). Default: as every POI, the sun's
     * reach plus `BUILDINGS_TUNING.sunShadowM`.
     */
    castM: z.number().positive().optional(),
    buildings: z.array(BuildingSchema).default([]),
    /** Kit pieces placed by hand (pillars, a porch slab, a lone wall). */
    pieces: z
      .array(
        z.object({
          id: LocalId.optional(),
          spec: KitPieceSpecSchema,
          position: Vec3,
          yawDeg: z.number().default(0),
          paint: PaintSchema.optional(),
          /** Drawn and collided with the interiors (P10.3 shows them near only); dry inside. */
          interior: z.boolean().default(false),
        }),
      )
      .default([]),
    props: z
      .array(
        z.object({
          /** Gives the prop an EntityId (`<poi>/prop:<id>`): one the game refers to. */
          id: LocalId.optional(),
          asset: z.string().regex(/^mdl\/[a-z0-9-]+$/, 'a model asset id: mdl/<name>'),
          position: Vec3,
          yawDeg: z.number().default(0),
          scale: Positive.default(1),
          collider: z.enum(['box', 'none']).default('box'),
          /**
           * The collider in the prop's own frame (unscaled). Default: a `PREFAB_DEFAULTS.propBoxM`
           * cube on the floor, until P10.3 has the model's bounds.
           */
          box: z.object({ center: Vec3, half: Vec3 }).optional(),
          interior: z.boolean().default(false),
        }),
      )
      .default([]),
    lights: z
      .array(
        z.object({
          id: LocalId,
          position: Vec3,
          kind: z.enum(['bulb', 'tube', 'lantern', 'oil-lamp']),
          color: Hex.optional(),
          intensity: Positive.optional(),
          rangeM: Positive.optional(),
          /** How much it flickers, 0 steady … 1. */
          flicker: Fraction.optional(),
          on: z.boolean().default(true),
          interior: z.boolean().default(true),
          /**
           * Its light under a shut door (P18.7): a glowing strip on the door's far side, centred
           * at `position` and facing along +z turned by `yawDeg`, following the lamp's level (its
           * flicker) while the door (a local door id) is shut.
           */
          leak: z
            .object({
              door: LocalId,
              position: Vec3,
              yawDeg: z.number().default(0),
              sizeM: z.tuple([Positive, Positive]),
            })
            .optional(),
        }),
      )
      .default([]),
    /** Named spots (spawns, scare anchors), feet positions. */
    markers: z
      .record(LocalId, z.object({ position: Vec3, yawDeg: z.number().default(0) }))
      .default({}),
    /** GDD §7.5. */
    hideSpots: z
      .array(
        z.object({
          id: LocalId,
          kind: z.enum(['almirah', 'under-charpai', 'water-tank', 'woodpile']),
          position: Vec3,
          yawDeg: z.number().default(0),
        }),
      )
      .default([]),
    interactables: z
      .array(
        z.object({
          id: LocalId,
          /** What it is to the interaction system (P11): `phone`, `radio`, `note`, `switch`… */
          kind: LocalId,
          position: Vec3,
          yawDeg: z.number().default(0),
        }),
      )
      .default([]),
    /**
     * Items lying here to pick up (P11.3): `item` its `item:<slug>`, `position` where it rests
     * (its model sits on y = 0 there), `count` units, `charges` a charged item's (default full).
     */
    items: z
      .array(
        z
          .object({
            id: LocalId,
            item: z
              .string()
              .regex(/^item:[a-z0-9-]+$/)
              .optional(),
            /** A paper to read instead (P11.6): it's filed in the letters folder when read. */
            document: z
              .string()
              .regex(/^doc:[a-z0-9-]+$/)
              .optional(),
            count: z.number().int().min(1).default(1),
            charges: z.number().int().min(1).optional(),
            position: Vec3,
            yawDeg: z.number().default(0),
          })
          .refine((i) => (i.item === undefined) !== (i.document === undefined), {
            message: 'an item to pick up names an item or a document, not both',
          }),
      )
      .default([]),
    /**
     * Things that hold items (P11.10): a tin trunk, an almirah's drawer. `position` is where it's
     * opened from (its lid or front); `key` the item that unlocks it (absent: not locked).
     */
    containers: z
      .array(
        z.object({
          id: LocalId,
          position: Vec3,
          yawDeg: z.number().default(0),
          items: z
            .array(
              z.object({
                item: z.string().regex(/^item:[a-z0-9-]+$/),
                count: z.number().int().min(1).default(1),
                charges: z.number().int().min(1).optional(),
              }),
            )
            .min(1),
          key: z
            .string()
            .regex(/^item:[a-z0-9-]+$/)
            .optional(),
        }),
      )
      .default([]),
    /** Volumes that fire when the player enters (Director, scripts). */
    triggers: z.array(BoxSchema.extend({ id: LocalId })).default([]),
    /** Volumes with their own ambience bed. */
    audioZones: z.array(BoxSchema.extend({ id: LocalId, sound: z.string().min(1) })).default([]),
    /** Extra collision boxes (walls of a yard, a well's kerb). */
    colliders: z
      .array(BoxSchema.extend({ surface: z.enum(SURFACES).default('stone') }))
      .default([]),
    /**
     * Painted surfaces on walls (P10.6): hand-painted boards (Kalam), printed film posters and
     * wall calendars (Mukta), painted at load into one atlas. `position` is on the wall's face at
     * the decal's centre; the decal looks along +z turned by `yawDeg` (as a prop's front).
     */
    decals: z
      .array(
        z.object({
          id: LocalId.optional(),
          kind: z.enum(DECAL_KINDS),
          position: Vec3,
          yawDeg: z.number().default(0),
          /** Width and height, metres. */
          sizeM: z.tuple([Positive, Positive]),
          /** Top down; `size` is the line's share of the height. Devanagari or Latin. */
          lines: z
            .array(z.object({ text: z.string().min(1), size: z.number().gt(0).max(1) }))
            .default([]),
          art: z.enum(DECAL_MOTIFS).optional(),
          /** The ground colour (a calendar's picture panel). Default: the kind's. */
          paint: Hex.optional(),
          /** Calendars: the month on the sheet, `YYYY-MM` (its name and day grid). */
          month: z
            .string()
            .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'YYYY-MM')
            .optional(),
          /** Drawn with the interior (fades and culls with it, stays dry). */
          interior: z.boolean().default(false),
        }),
      )
      .default([]),
  })
  .superRefine((prefab, ctx) => checkPrefab(prefab, ctx));

export type PoiPrefab = z.output<typeof PoiPrefabSchema>;
export type PoiPrefabInput = z.input<typeof PoiPrefabSchema>;
export type PrefabBuilding = PoiPrefab['buildings'][number];
export type PrefabStorey = PrefabBuilding['storeys'][number];
export type PrefabOpening = z.output<typeof PrefabOpeningSchema>;
export type PrefabRoof = PrefabBuilding['roof'];
export type PrefabPaint = PrefabBuilding['paint'];
export type PrefabDecalSpec = PoiPrefab['decals'][number];

// ── EntityIds (ARCHITECTURE §10.5) ─────────────────────────────────────────────────────────

/** `<poi>/<kind>:<id>`: a prefab thing's stable EntityId. */
export const entityId = (poi: string, kind: string, id: string): string => `${poi}/${kind}:${id}`;

/**
 * A door's local id: its own `door.id`, else `<building>-<storey>-<wall>-<n>`, the wall an edge
 * name or `p<i>` for partition i, n counting the doors along that wall from 0.
 */
export const doorLocalId = (
  building: string,
  storey: number,
  wall: string,
  n: number,
  own?: string,
): string => own ?? `${building}-${storey}-${wall}-${n}`;

/** A room's local id (one per enterable storey). */
export const roomLocalId = (building: string, storey: number): string => `${building}-${storey}`;

// ── Measurements shared with the expander ─────────────────────────────────────────────────

/** A storey's floor-to-floor (or, at the top, floor-to-wall-top) height. */
export const storeyHeight = (s: PrefabStorey, dims = KIT.dims): number => s.height ?? dims.storeyM;

/** The clear height inside a storey: up to the slab above, or the wall tops at the top. */
export const ceilingHeight = (b: PrefabBuilding, i: number, dims = KIT.dims): number => {
  const s = b.storeys[i];
  if (!s) return 0;
  return storeyHeight(s, dims) - (i < b.storeys.length - 1 ? dims.slabM : 0);
};

/** The length of the wall on an edge (centreline to centreline). */
export const edgeLength = (b: PrefabBuilding, edge: PrefabEdge): number =>
  edge === 'back' || edge === 'front' ? b.footprint[0] : b.footprint[1];

/** An opening's bottom and height with the kit's defaults filled in. */
export function openingSpan(
  o: z.input<typeof OpeningSpecSchema>,
  dims = KIT.dims,
): { readonly sill: number; readonly height: number } {
  const height =
    o.height ??
    (o.kind === 'door'
      ? dims.door.height
      : o.kind === 'window'
        ? dims.window.height
        : dims.shopfront.height);
  return { sill: o.sill ?? (o.kind === 'window' ? dims.window.sill : 0), height };
}

/** The roof's shape with its default. */
export const roofShape = (r: PrefabRoof): 'gable' | 'lean-to' | 'flat' =>
  r.shape ?? (r.style === 'rcc' ? 'flat' : 'gable');

/** A flight's rise: one storey, or onto the roof from the top (an RCC roof's slab too). */
export function stairsRise(b: PrefabBuilding, storey: number, dims = KIT.dims): number {
  const s = b.storeys[storey];
  if (!s) return 0;
  const top = storey === b.storeys.length - 1;
  return storeyHeight(s, dims) + (top && roofShape(b.roof) === 'flat' ? dims.slabM : 0);
}

// ── Cross-field rules ─────────────────────────────────────────────────────────────────────

type Path = (string | number)[];

function checkPrefab(prefab: PoiPrefab, ctx: z.RefinementCtx): void {
  const issue = (message: string, path: Path): void => {
    ctx.addIssue({ code: 'custom', message, path });
  };
  const dims = KIT.dims;

  /** Ids unique within a list. */
  const unique = (ids: readonly (string | undefined)[], path: Path, what: string): void => {
    const seen = new Set<string>();
    ids.forEach((id, i) => {
      if (id === undefined) return;
      if (seen.has(id)) issue(`duplicate ${what} id "${id}"`, [...path, i, 'id']);
      seen.add(id);
    });
  };
  unique(
    prefab.buildings.map((b) => b.id),
    ['buildings'],
    'building',
  );
  unique(
    prefab.pieces.map((p) => p.id),
    ['pieces'],
    'piece',
  );
  unique(
    prefab.props.map((p) => p.id),
    ['props'],
    'prop',
  );
  unique(
    prefab.lights.map((l) => l.id),
    ['lights'],
    'light',
  );
  unique(
    prefab.hideSpots.map((h) => h.id),
    ['hideSpots'],
    'hide spot',
  );
  unique(
    prefab.interactables.map((h) => h.id),
    ['interactables'],
    'interactable',
  );
  unique(
    prefab.items.map((h) => h.id),
    ['items'],
    'item',
  );
  unique(
    prefab.containers.map((h) => h.id),
    ['containers'],
    'container',
  );
  unique(
    prefab.triggers.map((h) => h.id),
    ['triggers'],
    'trigger',
  );
  unique(
    prefab.audioZones.map((h) => h.id),
    ['audioZones'],
    'audio zone',
  );
  unique(
    prefab.decals.map((d) => d.id),
    ['decals'],
    'decal',
  );
  prefab.decals.forEach((d, i) => {
    if (d.month !== undefined && d.kind !== 'calendar') {
      issue(`a ${d.kind} can't show a month (calendars only)`, ['decals', i, 'month']);
    }
  });

  /** Every door's id, generated or given, against every other. */
  const doors = new Map<string, string>();
  const door = (id: string, path: Path): void => {
    const other = doors.get(id);
    if (other !== undefined) issue(`duplicate door id "${id}" (also at ${other})`, path);
    else doors.set(id, path.join('.'));
  };

  /** One wall's openings: their extras fit their kind, they fit the wall and don't overlap. */
  const wall = (
    openings: readonly (PrefabOpening | z.input<typeof OpeningSpecSchema>)[],
    length: number,
    height: number,
    path: Path,
    doorId: (n: number, own?: string) => string,
  ): void => {
    let n = 0;
    const spans = openings.map((o, i) => {
      const at = [...path, i];
      const extra: Partial<PrefabOpening> = o;
      if (extra.door && o.kind !== 'door') issue(`a ${o.kind} can't have a door (doors only)`, at);
      if (extra.rolling !== undefined && o.kind !== 'shopfront') {
        issue(`a ${o.kind} can't have a rolling shutter (shopfronts only)`, at);
      }
      const { sill, height: h } = openingSpan(o, dims);
      if (o.x + o.width > length + 1e-6) {
        issue(`opening runs past the wall's end (${o.x + o.width} > ${length} m)`, at);
      }
      if (sill + h > height + 1e-6) {
        issue(`opening is taller than the wall (${sill + h} > ${height} m)`, at);
      }
      if (extra.awning) {
        const box = extra.rolling !== undefined ? dims.rolling.housingM : 0;
        const top = sill + h + box + PREFAB_DEFAULTS.awning.gapM + dims.awning.rootM;
        if (top > height + 1e-6)
          issue(`its awning stands above the wall (${top} > ${height} m)`, at);
      }
      const id = o.kind === 'door' && extra.door?.state !== 'none' ? doorId(n, extra.door?.id) : '';
      if (id !== '') door(id, at);
      if (o.kind === 'door') n++;
      return { x0: o.x, x1: o.x + o.width, i };
    });
    spans.sort((a, b) => a.x0 - b.x0);
    spans.forEach((s, k) => {
      const next = spans[k + 1];
      if (next && next.x0 < s.x1 - 1e-6) {
        issue(`openings ${s.i} and ${next.i} overlap at x = ${next.x0} m`, [...path, next.i]);
      }
    });
  };

  prefab.buildings.forEach((b, bi) => {
    const at: Path = ['buildings', bi];
    const shape = roofShape(b.roof);
    if ((b.roof.style === 'rcc') !== (shape === 'flat')) {
      issue(`a ${b.roof.style} roof can't be ${shape} (RCC roofs, and only they, are flat)`, [
        ...at,
        'roof',
      ]);
    }
    const [W, D] = b.footprint;
    b.storeys.forEach((s, si) => {
      const sp: Path = [...at, 'storeys', si];
      const H = storeyHeight(s, dims);
      for (const edge of PREFAB_EDGES) {
        const openings = s.openings[edge];
        if (!openings) continue;
        wall(openings, edgeLength(b, edge), H, [...sp, 'openings', edge], (n, own) =>
          entityId(prefab.poi, 'door', doorLocalId(b.id, si, edge, n, own)),
        );
      }
      s.partitions.forEach((p, pi) => {
        const pp: Path = [...sp, 'partitions', pi];
        const [x0, z0] = p.from;
        const [x1, z1] = p.to;
        if (![x0, z0, x1, z1].every(Number.isInteger)) {
          issue('a partition runs on the 1 m grid (whole metres)', pp);
        }
        if ((x0 !== x1) === (z0 !== z1)) {
          issue('a partition runs along x or z, and has a length', pp);
        }
        const inside = (x: number, z: number) => x >= 0 && x <= W && z >= 0 && z <= D;
        if (!inside(x0, z0) || !inside(x1, z1)) issue('a partition stays inside the footprint', pp);
        const length = Math.abs(x1 - x0) + Math.abs(z1 - z0);
        wall(p.openings, length, ceilingHeight(b, si, dims), [...pp, 'openings'], (n, own) =>
          entityId(prefab.poi, 'door', doorLocalId(b.id, si, `p${pi}`, n, own)),
        );
      });
    });
    b.balconies.forEach((bal, i) => {
      const bp: Path = [...at, 'balconies', i];
      if (bal.storey >= b.storeys.length) {
        issue(`no storey ${bal.storey} to put a balcony on`, [...bp, 'storey']);
      }
      if (bal.x + bal.width > edgeLength(b, bal.edge) + 1e-6) {
        issue("the balcony runs past the wall's end", bp);
      }
    });
    b.stairs.forEach((st, i) => {
      const sp: Path = [...at, 'stairs', i];
      if (st.storey >= b.storeys.length) {
        issue(`no storey ${st.storey} to climb from`, [...sp, 'storey']);
        return;
      }
      const run = st.run ?? stairsRise(b, st.storey, dims) * PREFAB_DEFAULTS.stairs.runPerRise;
      const end = st.climbs === 'left' ? st.x + run : st.x - run;
      if (end < -1e-6 || end > edgeLength(b, st.edge) + 1e-6) {
        issue(`the flight runs past the wall's end (its top at x = ${end} m)`, sp);
      }
    });
  });

  prefab.pieces.forEach(({ spec }, i) => {
    const at: Path = ['pieces', i, 'spec'];
    if (spec.kind === 'roof') {
      const shape = spec.shape ?? (spec.style === 'rcc' ? 'flat' : 'gable');
      if ((spec.style === 'rcc') !== (shape === 'flat')) {
        issue(`a ${spec.style} roof can't be ${shape} (RCC roofs, and only they, are flat)`, at);
      }
    }
    if (spec.kind === 'wall' && spec.openings) {
      // A lone wall's doors are part of the scenery: no EntityIds.
      wall(spec.openings, spec.width, spec.height ?? dims.storeyM, [...at, 'openings'], () => '');
    }
  });
}
