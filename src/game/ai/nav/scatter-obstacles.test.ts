import { NAV_TUNING } from '@content/tuning/nav';
import { TREE_TUNING } from '@content/tuning/trees';
import { BALL_STRIDE, createShapeSetBuilder, ROUND_STRIDE } from '@engine/nav/shapes';
import type { TerrainChunkData } from '@engine/procgen';
import { SCATTER_STRIDE } from '@engine/procgen';
import { createChunkHub } from '@game/world/chunk-hub';
import { describe, expect, it } from 'vitest';
import { createNavScatter, navScatterShapes } from './scatter-obstacles';

/** Instances: x, ground y, z, yaw, scale, (two unused here), rank. */
function instances(list: readonly (readonly [number, number, number, number, number, number])[]) {
  const data = new Float32Array(list.length * SCATTER_STRIDE);
  list.forEach(([x, y, z, yaw, scale, rank], i) => {
    data.set([x, y, z, yaw, scale], i * SCATTER_STRIDE);
    data[i * SCATTER_STRIDE + 7] = rank;
  });
  return data;
}

/** The hub only reads these fields of a chunk (a test stand-in for the terrain's data). */
function chunk(cx: number, cz: number, scatter: { id: string; data: Float32Array }[]) {
  return {
    cx,
    cz,
    originX: -1024 + cx * 64,
    originZ: -1024 + cz * 64,
    scatter,
  } as unknown as TerrainChunkData;
}

describe('navScatterShapes', () => {
  it('has every tree species and the props with colliders', () => {
    const shapes = navScatterShapes();
    for (const id of Object.keys(TREE_TUNING.species)) expect(shapes[id]?.kind).toBe('upright');
    expect(Object.values(shapes).some((s) => s.kind === 'ball')).toBe(true);
    expect(Object.values(shapes).some((s) => s.kind === 'lying')).toBe(true);
  });
});

describe('createNavScatter', () => {
  it('turns the tier’s instances in a rect into trunk, log and boulder obstacles', () => {
    const hub = createChunkHub();
    const scatter = createNavScatter({
      hub,
      chunkSizeM: 64,
      shapes: {
        tree: { kind: 'upright', radiusM: 0.4, heightM: 4 },
        log: { kind: 'lying', radiusM: 0.15, lengthM: 2.8 },
        rock: { kind: 'ball', radiusM: 0.7, liftM: 0.45, scaleBy: 2 },
      },
      tuning: NAV_TUNING.scatter,
      // Tier density 0: half the instances (rank < 0.5) stand.
      density: () => 0,
    });
    hub.apply(
      chunk(16, 16, [
        // Ranked: the third tree (rank 0.7) isn't drawn on this tier.
        {
          id: 'tree',
          data: instances([
            [10, 2, 10, 0, 1, 0.1],
            [12, 2, 10, 0, 2, 0.3],
            [14, 2, 10, 0, 1, 0.7],
          ]),
        },
        { id: 'log', data: instances([[20, 1, 20, Math.PI / 2, 1, 0.2]]) },
        { id: 'rock', data: instances([[30, 0, 30, 0, 1, 0.2]]) },
        { id: 'fern', data: instances([[40, 0, 40, 0, 1, 0.1]]) },
      ]),
    );
    expect(scatter.chunks).toBe(1);
    const out = createShapeSetBuilder();
    scatter.gather({ x0: 0, z0: 0, x1: 64, z1: 64 }, out);
    const set = out.take();
    // Two trees as upright cylinders from 0.3 m into the ground to their height × scale.
    expect(set.cylinders.length / ROUND_STRIDE).toBe(2);
    const second = Array.from(set.cylinders.slice(ROUND_STRIDE, ROUND_STRIDE + 5));
    expect(second[0]).toBe(12);
    expect(second[4]).toBeCloseTo(0.8, 5);
    expect((second[1] ?? 0) + (second[3] ?? 0)).toBeCloseTo(2 + 8, 5);
    expect((second[1] ?? 0) - (second[3] ?? 0)).toBeCloseTo(2 - NAV_TUNING.scatter.sinkM, 5);
    // The log lies along the yaw-turned x axis: yawed 90°, along z.
    expect(set.capsules.length / ROUND_STRIDE).toBe(1);
    const [, , , , , qx = 0, qy = 0, qz = 0, qw = 0] = Array.from(set.capsules);
    // Its local y axis turned: (2(xy − wz), 1 − 2(x² + z²), 2(yz + wx)).
    const axis = [2 * (qx * qy - qw * qz), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz + qw * qx)];
    expect(Math.abs(axis[2] ?? 0)).toBeCloseTo(1, 4);
    expect(axis[1]).toBeCloseTo(0, 4);
    // The rock's ball: radius and lift × its base scale.
    expect(set.balls.length / BALL_STRIDE).toBe(1);
    expect(Array.from(set.balls)).toEqual([30, 0.9, 30, 1.4].map((v) => Math.fround(v)));
    // Nothing for a rect elsewhere; nothing once the chunk unloads.
    scatter.gather({ x0: 200, z0: 200, x1: 264, z1: 264 }, out);
    expect(out.count).toBe(0);
    hub.unload(16, 16);
    expect(scatter.chunks).toBe(0);
    scatter.dispose();
  });
});
