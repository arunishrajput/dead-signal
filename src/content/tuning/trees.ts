import type { TreeRecipe } from '@engine/procgen/tree';
import type { AssetId } from '../../generated/assets';

/** One tree species (P5.3): how it's built, how it looks, sways and collides. */
export type TreeSpecies = {
  readonly recipe: TreeRecipe;
  /** Different seeds of the recipe; instances pick one by their rank. */
  readonly models: number;
  readonly bark: {
    readonly texture: AssetId;
    /** Multiplied into the bark texture. */
    readonly tint: string;
    /** Moss on the trunk's upward faces and lower metres (0–1). */
    readonly moss: number;
  };
  /** Foliage colours: the card texture's tint, from shadowed inner to sunlit outer leaves. */
  readonly foliage: { readonly dark: string; readonly light: string };
  readonly sway: {
    /** How far the top moves at wind strength 1, m. */
    readonly amplitudeM: number;
    readonly swayHz: number;
    readonly flutterM: number;
    readonly flutterHz: number;
  };
  /** The trunk's collider: a capsule this tall, its radius the trunk's at the foot × scale. */
  readonly collider: { readonly heightM: number };
};

/** How the foliage atlas is drawn (`game/world/foliage-texture.ts`): one cell per kind. */
export type FoliageAtlasTuning = {
  readonly cellPx: number;
  /** Alpha below this is cut away. */
  readonly alphaCutoff: number;
};

export type TreeTuning = {
  readonly species: Readonly<Record<'deodar' | 'pine' | 'oak', TreeSpecies>>;
  readonly atlas: FoliageAtlasTuning;
  /**
   * LOD distances (m) per quality tier: LOD0 up to `lod0M`, LOD1 up to `lod1M`, impostors beyond;
   * each switch dissolves over `fadeM` either side. `models`: how many of each species' models
   * are drawn (every model is a draw call per LOD and part: Low draws one, P6.3; Medium too, P10.8).
   */
  readonly lods: Readonly<
    Record<
      'low' | 'medium' | 'high' | 'ultra',
      { readonly lod0M: number; readonly lod1M: number; readonly models: number }
    >
  >;
  readonly fadeM: number;
  /** Trunk colliders within this distance of the player, refreshed this often. */
  readonly colliders: {
    readonly radiusM: number;
    readonly hysteresisM: number;
    readonly hz: number;
  };
  /**
   * Far impostors thin out (by rank, evenly) from `fromM`, keeping `keep` of them by `toM`: the
   * fog hides the gaps, and stacked rows of far trees were most of the impostors' cost.
   */
  readonly impostorThinning: {
    readonly fromM: number;
    readonly toM: number;
    readonly keep: number;
  };
  /** Impostor bake: views round the tree, and each view's size in the atlas. */
  readonly impostor: {
    readonly views: number;
    readonly widthPx: number;
    readonly heightPx: number;
  };
};

/** Cells in the foliage atlas (`game/world/foliage-texture.ts`). */
const CELLS = 5;

export const TREE_TUNING: TreeTuning = {
  species: {
    // Cedrus deodara: a dark, conical cathedral of drooping, tiered branches.
    deodar: {
      recipe: {
        heightM: 24,
        trunk: {
          baseRadiusM: 0.45,
          topRadiusM: 0.05,
          flare: 0.5,
          leanM: 0.6,
          wobbleM: 0.3,
          radialSegments: [8, 5],
          ringSpacingM: [2, 5],
        },
        crown: { shape: 'cone', baseFrac: 0.12, radiusM: 6 },
        branches: {
          count: [44, 18],
          pitchDeg: [-8, 25],
          droop: 0.25,
          radiusFrac: 0.35,
          radialSegments: [4, 3],
          jitter: 0.5,
        },
        foliage: {
          layout: 'spray',
          cardsPerBranch: [14, 6],
          cardSizeM: [2, 3.2],
          fromFrac: 0.2,
          tiltDeg: 30,
          roundNormals: 0.6,
          atlasCell: 0,
          atlasCells: CELLS,
        },
      },
      models: 2,
      bark: { texture: 'tex/bark-pine-01', tint: '#8f8478', moss: 0.25 },
      foliage: { dark: '#1d2b26', light: '#3f5a4c' },
      sway: { amplitudeM: 0.5, swayHz: 0.18, flutterM: 0.08, flutterHz: 1.1 },
      collider: { heightM: 4 },
    },
    // Pinus roxburghii (chir): a tall, bare, reddish trunk under an open crown of long needles.
    pine: {
      recipe: {
        heightM: 22,
        trunk: {
          baseRadiusM: 0.4,
          topRadiusM: 0.06,
          flare: 0.35,
          leanM: 1.2,
          wobbleM: 0.4,
          radialSegments: [8, 5],
          ringSpacingM: [2, 5],
        },
        crown: { shape: 'top', baseFrac: 0.55, radiusM: 4.5 },
        branches: {
          count: [26, 12],
          pitchDeg: [10, 35],
          droop: 0.1,
          radiusFrac: 0.4,
          radialSegments: [4, 3],
          jitter: 0.7,
        },
        foliage: {
          layout: 'tuft',
          cardsPerBranch: [6, 3],
          cardSizeM: [1.5, 2.3],
          fromFrac: 0.45,
          tiltDeg: 40,
          roundNormals: 0.5,
          atlasCell: 1,
          atlasCells: CELLS,
        },
      },
      models: 2,
      bark: { texture: 'tex/bark-pine-01', tint: '#a08068', moss: 0.1 },
      foliage: { dark: '#24331f', light: '#526b3a' },
      sway: { amplitudeM: 0.7, swayHz: 0.16, flutterM: 0.1, flutterHz: 0.9 },
      collider: { heightM: 4 },
    },
    // Quercus leucotrichophora (banj): a short, crooked, mossy trunk under a dense round crown.
    oak: {
      recipe: {
        heightM: 14,
        trunk: {
          baseRadiusM: 0.42,
          topRadiusM: 0.12,
          flare: 0.6,
          leanM: 1,
          wobbleM: 0.6,
          radialSegments: [8, 5],
          ringSpacingM: [1.5, 4],
        },
        crown: { shape: 'round', baseFrac: 0.3, radiusM: 5.5 },
        branches: {
          count: [36, 14],
          pitchDeg: [15, 45],
          droop: 0.15,
          radiusFrac: 0.45,
          radialSegments: [4, 3],
          jitter: 0.8,
        },
        foliage: {
          layout: 'cluster',
          cardsPerBranch: [12, 6],
          cardSizeM: [1.5, 2.6],
          fromFrac: 0.3,
          tiltDeg: 70,
          roundNormals: 0.75,
          atlasCell: 2,
          atlasCells: CELLS,
        },
      },
      models: 2,
      bark: { texture: 'tex/bark-pine-01', tint: '#6f6a60', moss: 0.6 },
      foliage: { dark: '#1c2a17', light: '#4b6234' },
      sway: { amplitudeM: 0.45, swayHz: 0.22, flutterM: 0.06, flutterHz: 1.4 },
      collider: { heightM: 3 },
    },
  },
  atlas: { cellPx: 512, alphaCutoff: 0.45 },
  lods: {
    low: { lod0M: 18, lod1M: 60, models: 1 },
    medium: { lod0M: 25, lod1M: 80, models: 1 },
    high: { lod0M: 35, lod1M: 110, models: 2 },
    ultra: { lod0M: 50, lod1M: 150, models: 2 },
  },
  fadeM: 3,
  colliders: { radiusM: 40, hysteresisM: 8, hz: 4 },
  impostorThinning: { fromM: 150, toM: 300, keep: 0.4 },
  impostor: { views: 8, widthPx: 128, heightPx: 256 },
};
