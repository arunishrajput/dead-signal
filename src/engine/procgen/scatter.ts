/**
 * Scatter (ARCHITECTURE §10.2, P5.2): where trees, undergrowth, rocks and debris stand, per chunk,
 * deterministically. Pure: it runs in the chunk workers and in tests from the same terrain.
 *
 * Each layer has one toroidal Poisson-disk tile the size of a chunk (points `spacingM` apart),
 * built once and reused in every chunk under a per-chunk shift and one of the 8 square symmetries,
 * so chunks differ and a chunk's own pattern has no seams. Candidates are then thinned:
 * - a density from zones (the world's biomes: a default, blended towards each zone's value);
 * - height and slope bands, a preference over the 4 ground weights;
 * - clearances: beyond a road's verge, a channel's bank, a pad's edge, authored exclusions;
 * - distance to instances of earlier layers (no fern inside a trunk).
 * A surviving candidate picks one of the layer's variants (deodar, pine or oak share the tree
 * layer, so species never stack), weighted by the variant's own zones and bands.
 *
 * Output per variant: `SCATTER_STRIDE` floats per instance (x, y, z, yaw, scale, the ground
 * normal's x and z, rank), sorted by rank: a uniform random number, so the first n instances are
 * an even thinning (lower quality tiers draw a prefix).
 */

import { poissonDisk } from './poisson';
import type { Rng } from './rng';
import { createRng } from './rng';
import type { GroundWeights, Terrain, TerrainPoint } from './terrain';
import { createTerrainFeatures, createTerrainSample } from './terrain';

export const SCATTER_STRIDE = 8;

/** A smooth band: 1 inside [min, max], fading to `floor` over `fade` outside it. */
export type ScatterBand = {
  readonly min: number;
  readonly max: number;
  readonly fade: number;
  /** The value far outside the band (default 0). */
  readonly floor?: number;
};

/** A value that is `default` everywhere, blended towards `zones[k]` inside zone k. */
export type ScatterZoned = { readonly default: number; readonly zones: readonly number[] };

export type ScatterVariantSpec = {
  readonly id: string;
  /** Relative share among the layer's variants, times its zone factor and bands. */
  readonly weight: ScatterZoned;
  readonly height?: ScatterBand;
  readonly slope?: ScatterBand;
  /** Multiplies the weight by dot(ground weights, preference). */
  readonly ground?: GroundWeights;
  readonly scale: readonly [number, number];
};

export type ScatterLayerSpec = {
  readonly id: string;
  /** Minimum distance between the layer's instances (the Poisson radius), m. */
  readonly spacingM: number;
  /** Chance a Poisson candidate stands (0–1). */
  readonly density: ScatterZoned;
  readonly height?: ScatterBand;
  /** Slope as 1 − normal.y (0 flat, ~0.3 at 45°). */
  readonly slope?: ScatterBand;
  /** Metres beyond a road's verge, a channel's bank and a pad's edge (negative: may intrude). */
  readonly clearance: { readonly roadM: number; readonly channelM: number; readonly padM: number };
  /** Keep this far from instances of earlier layers. */
  readonly avoid: readonly { readonly layer: string; readonly radiusM: number }[];
  readonly variants: readonly ScatterVariantSpec[];
};

export type ScatterSpec = {
  readonly seed: number;
  /** The zones `ScatterZoned` values refer to, in order (the world's biome zones). */
  readonly zones: readonly {
    readonly center: TerrainPoint;
    readonly radiusM: number;
    readonly blendM: number;
  }[];
  /** Circles nothing stands in. */
  readonly exclusions: readonly { readonly center: TerrainPoint; readonly radiusM: number }[];
  /** Layers in order: later layers can avoid earlier ones. */
  readonly layers: readonly ScatterLayerSpec[];
};

/** One variant's instances in a chunk (`SCATTER_STRIDE` floats each, sorted by rank). */
export type ScatterInstances = { readonly id: string; readonly data: Float32Array };

export type ScatterGrid = { readonly halfExtentM: number; readonly chunkSizeM: number };

export type Scatter = {
  /** Every variant's instances in chunk (cx, cz); variants with none are left out. */
  chunk(cx: number, cz: number): ScatterInstances[];
};

/** Slope from forward differences over this step, m. */
const SLOPE_STEP_M = 1;

function smoothstep(e0: number, e1: number, x: number): number {
  const t = (x - e0) / (e1 - e0);
  const c = Math.min(1, Math.max(0, t));
  return c * c * (3 - 2 * c);
}

export function bandValue(band: ScatterBand | undefined, x: number): number {
  if (!band) return 1;
  const floor = band.floor ?? 0;
  const f = band.fade;
  const inside =
    f > 0
      ? Math.min(smoothstep(band.min - f, band.min, x), 1 - smoothstep(band.max, band.max + f, x))
      : x >= band.min && x <= band.max
        ? 1
        : 0;
  return floor + (1 - floor) * inside;
}

/** The 8 symmetries of the square, applied to a point in [0, size)². */
function symmetric(s: number, x: number, y: number, size: number): [number, number] {
  const a = s & 4 ? y : x;
  const b = s & 4 ? x : y;
  return [s & 1 ? size - a : a, s & 2 ? size - b : b];
}

export function createScatter(terrain: Terrain, spec: ScatterSpec, grid: ScatterGrid): Scatter {
  const size = grid.chunkSizeM;
  const tiles = new Map<string, Float32Array>();
  const tileOf = (layer: ScatterLayerSpec): Float32Array => {
    let tile = tiles.get(layer.id);
    if (!tile) {
      tile = poissonDisk(createRng(spec.seed, 'scatter-tile', layer.id), {
        width: size,
        height: size,
        radius: layer.spacingM,
        wrap: true,
      });
      tiles.set(layer.id, tile);
    }
    return tile;
  };
  const zoneWeights = new Float64Array(spec.zones.length);
  const zoned = (value: ScatterZoned): number => {
    let v = value.default;
    for (let k = 0; k < spec.zones.length; k++) {
      const w = zoneWeights[k] ?? 0;
      if (w > 0) v += ((value.zones[k] ?? value.default) - v) * w;
    }
    return v;
  };
  const sample = createTerrainSample();
  const features = createTerrainFeatures(terrain.spec);
  const roads = terrain.roads;
  const channels = terrain.channels;
  const channelBanks = terrain.spec.channels.map((c) => c.widthM / 2 + c.bankM);
  const pads = terrain.spec.pads;

  return {
    chunk(cx, cz) {
      const originX = -grid.halfExtentM + cx * size;
      const originZ = -grid.halfExtentM + cz * size;
      /** Accepted positions per layer id (x, z interleaved), for later layers' `avoid`. */
      const placed = new Map<string, number[]>();
      const out = new Map<string, number[]>();

      for (const layer of spec.layers) {
        const rng: Rng = createRng(spec.seed, 'scatter', layer.id, cx, cz);
        const tile = tileOf(layer);
        const shiftX = rng.next() * size;
        const shiftZ = rng.next() * size;
        const symmetry = rng.int(0, 8);
        const mine: number[] = [];
        placed.set(layer.id, mine);
        const weights = new Float64Array(layer.variants.length);

        for (let i = 0; i < tile.length; i += 2) {
          // Every candidate draws the same numbers whether it survives or not, so a change to
          // one rule doesn't reshuffle the rest of the chunk.
          const roll = rng.next();
          const pick = rng.next();
          const u = rng.next();
          const yaw = rng.next() * Math.PI * 2;
          const rank = rng.next();

          const [sx, sz] = symmetric(symmetry, tile[i] ?? 0, tile[i + 1] ?? 0, size);
          const x = originX + ((sx + shiftX) % size);
          const z = originZ + ((sz + shiftZ) % size);

          let excluded = false;
          for (const e of spec.exclusions) {
            if (Math.hypot(x - e.center[0], z - e.center[1]) < e.radiusM) excluded = true;
          }
          for (const pad of pads) {
            const d = Math.hypot(x - pad.center[0], z - pad.center[1]);
            if (d < pad.radiusM + layer.clearance.padM) excluded = true;
          }
          if (excluded) continue;

          for (let k = 0; k < spec.zones.length; k++) {
            const zone = spec.zones[k];
            if (!zone) continue;
            const d = Math.hypot(x - zone.center[0], z - zone.center[1]);
            zoneWeights[k] = 1 - smoothstep(zone.radiusM, zone.radiusM + zone.blendM, d);
          }
          const density = zoned(layer.density);
          if (density <= 0 || roll >= density) continue;

          terrain.features(x, z, features);
          for (let k = 0; k < roads.length; k++) {
            const road = roads[k];
            const d = features.roadDistanceM[k] ?? Number.POSITIVE_INFINITY;
            if (road && d < road.widthM / 2 + road.shoulderM + layer.clearance.roadM) {
              excluded = true;
            }
          }
          for (let k = 0; k < channels.length; k++) {
            const d = features.channelDistanceM[k] ?? Number.POSITIVE_INFINITY;
            if (d < (channelBanks[k] ?? 0) + layer.clearance.channelM) excluded = true;
          }
          if (excluded) continue;

          let tooClose = false;
          for (const avoid of layer.avoid) {
            const others = placed.get(avoid.layer);
            if (!others) continue;
            const r2 = avoid.radiusM * avoid.radiusM;
            for (let j = 0; j < others.length && !tooClose; j += 2) {
              const dx = (others[j] ?? 0) - x;
              const dz = (others[j + 1] ?? 0) - z;
              if (dx * dx + dz * dz < r2) tooClose = true;
            }
          }
          if (tooClose) continue;

          terrain.sample(x, z, sample);
          const y = sample.height;
          const dhx = (terrain.height(x + SLOPE_STEP_M, z) - y) / SLOPE_STEP_M;
          const dhz = (terrain.height(x, z + SLOPE_STEP_M) - y) / SLOPE_STEP_M;
          const len = Math.hypot(dhx, 1, dhz);
          const nx = -dhx / len;
          const ny = 1 / len;
          const nz = -dhz / len;
          const slope = 1 - ny;
          const keep = bandValue(layer.height, y) * bandValue(layer.slope, slope);
          // A second roll for the masks, from the same draw (keeps the stream aligned).
          if (keep <= 0 || roll >= density * keep) continue;

          let total = 0;
          layer.variants.forEach((variant, v) => {
            let w = zoned(variant.weight);
            w *= bandValue(variant.height, y) * bandValue(variant.slope, slope);
            if (variant.ground) {
              let g = 0;
              for (let c = 0; c < 4; c++) g += (sample.ground[c] ?? 0) * (variant.ground[c] ?? 0);
              w *= g;
            }
            weights[v] = Math.max(0, w);
            total += weights[v] ?? 0;
          });
          if (total <= 0) continue;
          let chosen = 0;
          let acc = (weights[0] ?? 0) / total;
          while (chosen < layer.variants.length - 1 && pick >= acc) {
            chosen++;
            acc += (weights[chosen] ?? 0) / total;
          }
          const variant = layer.variants[chosen];
          if (!variant) continue;

          mine.push(x, z);
          const [s0, s1] = variant.scale;
          let list = out.get(variant.id);
          if (!list) {
            list = [];
            out.set(variant.id, list);
          }
          list.push(x, y, z, yaw, s0 + (s1 - s0) * u, nx, nz, rank);
        }
      }

      const result: ScatterInstances[] = [];
      for (const [id, list] of out) {
        const count = list.length / SCATTER_STRIDE;
        const order = Array.from({ length: count }, (_, i) => i).sort(
          (a, b) => (list[a * SCATTER_STRIDE + 7] ?? 0) - (list[b * SCATTER_STRIDE + 7] ?? 0),
        );
        const data = new Float32Array(list.length);
        order.forEach((src, dst) => {
          for (let k = 0; k < SCATTER_STRIDE; k++) {
            data[dst * SCATTER_STRIDE + k] = list[src * SCATTER_STRIDE + k] ?? 0;
          }
        });
        result.push({ id, data });
      }
      return result;
    },
  };
}
