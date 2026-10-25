import type { AssetId } from '../../generated/assets';
import type { RoadKind } from '../schemas/world.schema';
import type { SurfaceId } from '../world/surfaces';

/**
 * How one kind of road looks (P5.1, `game/world/road-material.ts`). Lengths in metres, colours
 * sRGB `#rrggbb`. Amounts are 0–1 (0 turns a feature off).
 */
export type RoadLook = {
  readonly texture: AssetId;
  /** Multiplied into the texture's colour. */
  readonly tint: string;
  /** Multiplies the texture's roughness. */
  readonly roughness: number;
  /** What footsteps hear on the paved part. */
  readonly surface: SurfaceId;
  /** Alligator cracking: Voronoi cell edges in patches. */
  readonly cracks: {
    readonly amount: number;
    readonly cellM: number;
    readonly width: number;
    readonly color: string;
  };
  /** Blobs of broken surface, mostly in the wheel paths; puddles when wet. */
  readonly potholes: { readonly amount: number; readonly scaleM: number; readonly color: string };
  /** Rectangular repairs in fresher, smoother bitumen. */
  readonly patches: {
    readonly amount: number;
    readonly widthM: number;
    readonly lengthM: number;
    readonly color: string;
  };
  /** The paved edge crumbles up to `breakupM` in from the edge; mud washes over it. */
  readonly edge: { readonly breakupM: number; readonly dirt: number; readonly dirtColor: string };
  /** A dashed, worn centre line (null: none). */
  readonly centreLine: {
    readonly widthM: number;
    readonly dashM: number;
    readonly gapM: number;
    readonly color: string;
    /** 0 fresh … 1 gone. */
    readonly wear: number;
  } | null;
  /** Moss in the cracks and along the edges. */
  readonly moss: { readonly amount: number; readonly color: string };
  /** How much water the surface soaks up when wet (P7 drives the wetness). */
  readonly porosity: number;
  /**
   * Depth bias (polygon offset units, more negative wins). Roads of a kind that are laid first in
   * the layout should win where ribbons overlap at junctions.
   */
  readonly depthBias: number;
};

export type MilestoneTuning = {
  /** Small stones this often along the road, and a kilometre stone every `kmEvery` of them. */
  readonly spacingM: number;
  readonly kmEvery: number;
  /** Metres beyond the paved edge, on the left of the direction the road is authored in. */
  readonly offsetM: number;
  /** Width, depth, height of the kilometre stone and the small stone (a rounded top included). */
  readonly km: { readonly widthM: number; readonly depthM: number; readonly heightM: number };
  readonly small: { readonly widthM: number; readonly depthM: number; readonly heightM: number };
  /** The painted cap starts this far down from the top (yellow on a kilometre stone). */
  readonly capM: number;
  readonly bodyColor: string;
  readonly capColor: string;
  readonly smallCapColor: string;
};

export type KerbTuning = {
  /** Kerbs line curves tighter than this radius, on their outside. */
  readonly curveRadiusM: number;
  /** Curvature is measured over this length of road. */
  readonly windowM: number;
  /** Shorter runs are dropped; runs extend this much past the tight part. */
  readonly minRunM: number;
  readonly extendM: number;
  /** One block, and the distance from one block's start to the next. */
  readonly blockM: { readonly length: number; readonly width: number; readonly height: number };
  readonly pitchM: number;
  /** Gap from the paved edge to the block's road face. */
  readonly offsetM: number;
  /** Alternating paint. */
  readonly colors: readonly [string, string];
};

export type RoadTuning = {
  readonly ribbon: {
    /** Extra mesh beyond the paved edge, room for the crumbling edge. */
    readonly marginM: number;
    /** Cross-fall from the crown to the edges (rise per metre of half-width). */
    readonly crossFall: number;
    /** The paved edge sits this far above the graded ground… */
    readonly liftM: number;
    /**
     * …plus this much per metre from the camera (vertex shader): coarser terrain LODs can bulge
     * a few centimetres above the road's grade at its edges.
     */
    readonly liftPerM: number;
    readonly divisions: number;
    /** A later road's ribbon stops this far inside an earlier road's paved edge at a junction. */
    readonly junctionOverlapM: number;
    /** No ribbon where the ground falls this far below the road (a bridge's gap, P10). */
    readonly bridgeGapM: number;
  };
  /** Kinds without a look (footpaths) are graded into the terrain only. */
  readonly looks: Partial<Record<RoadKind, RoadLook>>;
  /** Which kinds get milestones and kerbs. */
  readonly milestoneKinds: readonly RoadKind[];
  readonly kerbKinds: readonly RoadKind[];
  readonly milestones: MilestoneTuning;
  readonly kerbs: KerbTuning;
};

/** Monsoon asphalt neglected since 1986 (GDD §6.1, §13). */
const ASPHALT_BASE = {
  texture: 'tex/asphalt-01',
  roughness: 1,
  surface: 'stone',
  porosity: 0.35,
} as const;

export const ROAD_TUNING: RoadTuning = {
  ribbon: {
    marginM: 0.6,
    crossFall: 0.025,
    liftM: 0.03,
    liftPerM: 0.0016,
    divisions: 2,
    junctionOverlapM: 1,
    bridgeGapM: 0.05,
  },
  looks: {
    highway: {
      ...ASPHALT_BASE,
      tint: '#8a8a88',
      cracks: { amount: 0.3, cellM: 0.22, width: 0.025, color: '#151413' },
      potholes: { amount: 0.25, scaleM: 2.2, color: '#14110e' },
      patches: { amount: 0.22, widthM: 1.6, lengthM: 3.2, color: '#1f1f20' },
      edge: { breakupM: 0.45, dirt: 0.7, dirtColor: '#4a3d30' },
      centreLine: { widthM: 0.12, dashM: 3, gapM: 4.5, color: '#b5b2a6', wear: 0.5 },
      moss: { amount: 0.25, color: '#3a4524' },
      depthBias: -4,
    },
    service: {
      ...ASPHALT_BASE,
      tint: '#7f8080',
      cracks: { amount: 0.5, cellM: 0.2, width: 0.03, color: '#151413' },
      potholes: { amount: 0.4, scaleM: 1.8, color: '#14110e' },
      patches: { amount: 0.12, widthM: 1.4, lengthM: 2.6, color: '#222223' },
      edge: { breakupM: 0.6, dirt: 0.85, dirtColor: '#463a2d' },
      centreLine: null,
      moss: { amount: 0.6, color: '#36421f' },
      depthBias: -3,
    },
    drive: {
      texture: 'tex/gravel-01',
      tint: '#9a948a',
      roughness: 1,
      surface: 'gravel',
      cracks: { amount: 0, cellM: 1, width: 0.05, color: '#1b1a19' },
      potholes: { amount: 0.3, scaleM: 1.6, color: '#241e18' },
      patches: { amount: 0, widthM: 1, lengthM: 1, color: '#2c2c2d' },
      edge: { breakupM: 0.5, dirt: 0.6, dirtColor: '#4a3d30' },
      centreLine: null,
      moss: { amount: 0.5, color: '#3a4524' },
      porosity: 0.7,
      depthBias: -2,
    },
    lane: {
      ...ASPHALT_BASE,
      tint: '#857f78',
      cracks: { amount: 0.4, cellM: 0.2, width: 0.03, color: '#171513' },
      potholes: { amount: 0.35, scaleM: 1.5, color: '#16120f' },
      patches: { amount: 0.3, widthM: 1.2, lengthM: 2.2, color: '#232221' },
      edge: { breakupM: 0.5, dirt: 0.9, dirtColor: '#4a3c2e' },
      centreLine: null,
      moss: { amount: 0.4, color: '#3a4524' },
      depthBias: -2,
    },
  },
  milestoneKinds: ['highway'],
  kerbKinds: ['highway', 'service'],
  // Indian highway milestones: a white stone with a rounded top, painted yellow on national
  // highways; small white stones between them (GDD §13).
  milestones: {
    spacingM: 200,
    kmEvery: 5,
    offsetM: 1,
    km: { widthM: 0.5, depthM: 0.2, heightM: 0.8 },
    small: { widthM: 0.22, depthM: 0.12, heightM: 0.35 },
    capM: 0.32,
    bodyColor: '#d6d2c6',
    capColor: '#c9a227',
    smallCapColor: '#d6d2c6',
  },
  kerbs: {
    curveRadiusM: 45,
    windowM: 12,
    minRunM: 10,
    extendM: 4,
    blockM: { length: 0.6, width: 0.25, height: 0.22 },
    pitchM: 0.66,
    offsetM: 0.1,
    colors: ['#1c1c1c', '#d8d6cf'],
  },
};
