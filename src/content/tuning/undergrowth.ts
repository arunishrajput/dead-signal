import type { PlantRecipe } from '@engine/procgen/plant';
import type { AssetId } from '../../generated/assets';

/** Distances per quality tier are these × the tier's factor (`UNDERGROWTH_TUNING.tierScale`). */
type Lods = {
  /** LOD0 up to here, LOD1 beyond, and nothing past `fadeOutM` (a dithered fade). */
  readonly lod0M: number;
  readonly fadeOutM: number;
};

/** A trunk-like collider, a lying log or a rock's ball (pooled, `scatter-colliders.ts`). */
export type PropCollider =
  | { readonly kind: 'upright'; readonly radiusM: number; readonly heightM: number }
  | { readonly kind: 'lying'; readonly radiusM: number; readonly lengthM: number }
  | { readonly kind: 'ball'; readonly radiusM: number; readonly liftM: number };

/** A procedural plant (fern, bush): cards from the foliage atlas, swaying. */
export type PlantKind = {
  readonly kind: 'plant';
  readonly recipe: PlantRecipe;
  readonly foliage: { readonly dark: string; readonly light: string };
  readonly sway: { readonly amplitudeM: number; readonly flutterM: number; readonly hz: number };
  readonly lods: Lods;
  /** Leans with the slope (0 upright … 1 the ground's normal). */
  readonly align: number;
};

/** A scanned model (rocks, logs): its glb's LOD0/LOD1, placed on the ground. */
export type ModelKind = {
  readonly kind: 'model';
  readonly asset: AssetId;
  /** The scatter's scale is multiplied by this (rock_07 is a 0.3 m stone). */
  readonly baseScale: number;
  readonly align: number;
  /** Sunk into the ground by this × scale, m (slopes, uneven scans). */
  readonly sinkM: number;
  readonly lods: Lods;
  readonly collider: PropCollider | null;
  /** LOD0 casts moon shadows. */
  readonly shadows: boolean;
};

export type UndergrowthTuning = {
  /** By scatter variant id (`content/world/scatter.ts`). */
  readonly kinds: Readonly<Record<string, PlantKind | ModelKind>>;
  readonly fadeM: number;
  readonly tierScale: Readonly<Record<'low' | 'medium' | 'high' | 'ultra', number>>;
  /** Colliders within this distance of the player, refreshed this often. */
  readonly colliders: {
    readonly radiusM: number;
    readonly hysteresisM: number;
    readonly hz: number;
  };
};

/** Cells in the foliage atlas (`game/world/foliage-texture.ts`): 3 fern, 4 bush. */
const CELLS = 5;

export const UNDERGROWTH_TUNING: UndergrowthTuning = {
  kinds: {
    fern: {
      kind: 'plant',
      recipe: {
        kind: 'fronds',
        cards: [14, 7],
        sizeM: [0.9, 1.1],
        widthFrac: 0.42,
        arch: 0.55,
        radiusM: 0,
        segments: [4, 2],
        roundNormals: 0.5,
        atlasCell: 3,
        atlasCells: CELLS,
      },
      foliage: { dark: '#1a2914', light: '#4d6a2c' },
      sway: { amplitudeM: 0.08, flutterM: 0.05, hz: 1.6 },
      lods: { lod0M: 18, fadeOutM: 45 },
      align: 0.4,
    },
    bush: {
      kind: 'plant',
      recipe: {
        kind: 'dome',
        cards: [36, 14],
        sizeM: [0.7, 1],
        widthFrac: 1,
        arch: 1.1,
        radiusM: 1.1,
        segments: [1, 1],
        roundNormals: 0.75,
        atlasCell: 4,
        atlasCells: CELLS,
      },
      foliage: { dark: '#1b2716', light: '#4a5f30' },
      sway: { amplitudeM: 0.06, flutterM: 0.04, hz: 1.3 },
      lods: { lod0M: 22, fadeOutM: 60 },
      align: 0.25,
    },
    rock: {
      kind: 'model',
      asset: 'mdl/rock-01',
      baseScale: 2.6,
      align: 0.6,
      sinkM: 0.06,
      lods: { lod0M: 25, fadeOutM: 80 },
      collider: null,
      shadows: true,
    },
    boulder: {
      kind: 'model',
      asset: 'mdl/boulder-01',
      baseScale: 1,
      align: 0.5,
      sinkM: 0.25,
      lods: { lod0M: 40, fadeOutM: 160 },
      collider: { kind: 'ball', radiusM: 0.7, liftM: 0.45 },
      shadows: true,
    },
    log: {
      kind: 'model',
      asset: 'mdl/log-01',
      // The scan is a slim 3 m trunk; fallen deodar and pine are heavier.
      baseScale: 1.4,
      align: 1,
      sinkM: 0.06,
      lods: { lod0M: 25, fadeOutM: 70 },
      collider: { kind: 'lying', radiusM: 0.15, lengthM: 2.8 },
      shadows: true,
    },
    stump: {
      kind: 'model',
      asset: 'mdl/stump-01',
      baseScale: 1,
      align: 0.4,
      sinkM: 0.1,
      lods: { lod0M: 25, fadeOutM: 70 },
      collider: { kind: 'upright', radiusM: 0.35, heightM: 0.6 },
      shadows: true,
    },
    roots: {
      kind: 'model',
      asset: 'mdl/roots-01',
      baseScale: 1,
      align: 0.8,
      sinkM: 0.2,
      lods: { lod0M: 25, fadeOutM: 60 },
      collider: null,
      shadows: false,
    },
  },
  fadeM: 3,
  tierScale: { low: 0.6, medium: 0.8, high: 1, ultra: 1.3 },
  colliders: { radiusM: 30, hysteresisM: 6, hz: 4 },
};
