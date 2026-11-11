import type { NavTuning } from '@content/tuning/nav';
import { TREE_TUNING } from '@content/tuning/trees';
import type { PropCollider } from '@content/tuning/undergrowth';
import { UNDERGROWTH_TUNING } from '@content/tuning/undergrowth';
import type { NavTileRect } from '@engine/nav/config';
import type { ShapeSetBuilder } from '@engine/nav/shapes';
import { SCATTER_STRIDE } from '@engine/procgen';
import type { ChunkHub } from '@game/world/chunk-hub';

/** A variant's obstacle at scale 1 (its collider's shape) and its base scale. */
export type NavScatterShape = PropCollider & { readonly scaleBy?: number };

/**
 * Obstacles for scattered things: the same shapes as their pooled colliders (trunks, logs,
 * boulders; `scatter-colliders.ts`), which only exist within 40 m of the player, while the
 * navmesh needs them in every tile. Undergrowth models' centre offsets (known only once a model
 * loads) are left out: a few centimetres for these props.
 */
export function navScatterShapes(): Readonly<Record<string, NavScatterShape>> {
  const shapes: Record<string, NavScatterShape> = {};
  for (const [id, s] of Object.entries(TREE_TUNING.species)) {
    shapes[id] = {
      kind: 'upright',
      radiusM: s.recipe.trunk.baseRadiusM,
      heightM: s.collider.heightM,
    };
  }
  for (const [id, kind] of Object.entries(UNDERGROWTH_TUNING.kinds)) {
    if (kind.kind === 'model' && kind.collider) {
      shapes[id] = { ...kind.collider, scaleBy: kind.baseScale };
    }
  }
  return shapes;
}

export type NavScatter = {
  /** Adds the obstacles of the instances standing in the rect (and a little past it). */
  gather(rect: NavTileRect, out: ShapeSetBuilder): void;
  /** Chunks with scatter known. */
  readonly chunks: number;
  dispose(): void;
};

type Chunk = { x0: number; z0: number; size: number; layers: Map<string, Float32Array> };

/** How far past a rect an obstacle's centre may stand and still reach into it, m. */
const REACH_M = 4;

/**
 * Keeps every shown chunk's scatter (from the terrain's chunk hub) and turns the instances drawn
 * on this tier (`density()`: rank below it) into obstacle shapes.
 */
export function createNavScatter(deps: {
  readonly hub: ChunkHub;
  readonly chunkSizeM: number;
  readonly shapes: Readonly<Record<string, NavScatterShape>>;
  readonly tuning: NavTuning['scatter'];
  /** The share of each chunk's instances drawn now (the tier's vegetation density). */
  readonly density: () => number;
}): NavScatter {
  const { shapes, tuning } = deps;
  const chunks = new Map<string, Chunk>();
  const unsubscribe = deps.hub.subscribe({
    apply(data) {
      const layers = new Map<string, Float32Array>();
      for (const layer of data.scatter ?? [])
        if (shapes[layer.id]) layers.set(layer.id, layer.data);
      chunks.set(`${data.cx},${data.cz}`, {
        x0: data.originX,
        z0: data.originZ,
        size: deps.chunkSizeM,
        layers,
      });
    },
    unload(cx, cz) {
      chunks.delete(`${cx},${cz}`);
    },
  });

  return {
    gather(rect, out) {
      const density = tuning.densityBase + (1 - tuning.densityBase) * deps.density();
      for (const chunk of chunks.values()) {
        if (
          chunk.x0 > rect.x1 + REACH_M ||
          chunk.x0 + chunk.size < rect.x0 - REACH_M ||
          chunk.z0 > rect.z1 + REACH_M ||
          chunk.z0 + chunk.size < rect.z0 - REACH_M
        ) {
          continue;
        }
        for (const [id, list] of chunk.layers) {
          const shape = shapes[id];
          if (!shape) continue;
          for (let i = 0; i < list.length; i += SCATTER_STRIDE) {
            // Instances are ranked: the tier keeps those below its density.
            if ((list[i + 7] ?? 1) >= density) break;
            const x = list[i] ?? 0;
            const z = list[i + 2] ?? 0;
            if (x < rect.x0 - REACH_M || x > rect.x1 + REACH_M) continue;
            if (z < rect.z0 - REACH_M || z > rect.z1 + REACH_M) continue;
            addObstacle(out, shape, list, i, tuning.sinkM);
          }
        }
      }
    },
    get chunks() {
      return chunks.size;
    },
    dispose: unsubscribe,
  };
}

/** One instance's obstacle, placed as `scatter-colliders.ts` places its collider. */
function addObstacle(
  out: ShapeSetBuilder,
  shape: NavScatterShape,
  list: Float32Array,
  i: number,
  sinkM: number,
): void {
  const s = (list[i + 4] ?? 1) * (shape.scaleBy ?? 1);
  const x = list[i] ?? 0;
  const ground = list[i + 1] ?? 0;
  const z = list[i + 2] ?? 0;
  if (shape.kind === 'ball') {
    out.ball(x, ground + shape.liftM * s, z, shape.radiusM * s);
    return;
  }
  const radius = shape.radiusM * s;
  if (shape.kind === 'upright') {
    // From `sinkM` into the ground (slopes) to the collider's height.
    const half = (shape.heightM * s + sinkM) / 2;
    out.round('cylinder', x, ground - sinkM + half, z, half, radius, 0, 0, 0, 1);
    return;
  }
  // Lying along the model's x axis: the capsule's y axis turned onto x (−90° about z), then yawed.
  const half = Math.max(0.05, (shape.lengthM * s) / 2 - radius);
  const yaw = list[i + 3] ?? 0;
  const cy = Math.cos(yaw / 2);
  const sy = Math.sin(yaw / 2);
  const qz = -Math.SQRT1_2;
  const qw = Math.SQRT1_2;
  out.round('capsule', x, ground + radius, z, half, radius, sy * qz, sy * qw, cy * qz, cy * qw);
}
