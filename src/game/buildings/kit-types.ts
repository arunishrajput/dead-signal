import type { KitDims, KitPieceSpec, KitSlot, OpeningSpec } from '@content/schemas/kit.schema';
import type { SurfaceId } from '@content/world/surfaces';
import type { GeometryData } from '@engine/procgen';

export type { KitDims, KitPieceSpec, KitSlot, OpeningSpec };

/** A wall piece's spec, and the other kinds by name. */
export type KitSpecOf<K extends KitPieceSpec['kind']> = Extract<KitPieceSpec, { kind: K }>;

export type V3 = readonly [number, number, number];

/** One slot's share of a kit piece, in the piece's frame. */
export type KitGeometry = GeometryData & {
  /** Per vertex, 0 indoors … 1 outdoors: scales wetness, moss and rain streaks. */
  readonly exposure: Float32Array;
  /**
   * The slot's texture turns a quarter on this geometry (the rolling shutter's slats run across;
   * a corrugated roof's run down the slope). `uvs` are already turned; `batchKit` turns its
   * world UVs too.
   */
  readonly uvTurn?: boolean;
};

/** A simplified collision box in the piece's frame. */
export type KitCollider = {
  readonly center: V3;
  readonly half: V3;
  /** Rotation as a quaternion [x, y, z, w] (pitched roofs, stair ramps); omitted = axis-aligned. */
  readonly rotation?: readonly [number, number, number, number];
  /** Footsteps: what the box's top is made of (`KIT.surfaces`). */
  readonly surface: SurfaceId;
};

/** A hole cut in a wall piece. */
export type KitOpening = {
  readonly kind: 'door' | 'window' | 'shopfront';
  /** The cut's rectangle in the piece's frame: centre (on the wall's centre plane), size. */
  readonly center: V3;
  readonly width: number;
  readonly height: number;
  /** The wall's outside normal. */
  readonly outward: V3;
  /** Face width of the frame inside the cut (0: none); the clear opening is inside it. */
  readonly frameM: number;
};

export type KitPiece = {
  readonly parts: Partial<Record<KitSlot, KitGeometry>>;
  readonly colliders: readonly KitCollider[];
  readonly openings: readonly KitOpening[];
};
