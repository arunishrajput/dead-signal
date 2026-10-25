import { exposeDebug } from '@engine/debug/ds';
import { useEffect } from 'react';
import { createTerrainWorkers } from './terrain-workers';
import type { OpenWorld } from './world-level';

type WorldTerrainProps = {
  readonly world: OpenWorld;
};

/**
 * The open world's terrain (ARCHITECTURE §10.2): owns the chunk workers. Debug:
 * `__DS__.terrain.generate(cx, cz, lod?, collider?)` runs one chunk through a worker and
 * summarizes it (a round trip for tests); `__DS__.terrain.stats()` reports the pool.
 */
export function WorldTerrain({ world }: WorldTerrainProps): null {
  useEffect(() => {
    const workers = createTerrainWorkers({ spec: world.spec, grid: world.grid });
    const removeDebug = exposeDebug('terrain', {
      generate: async (cx: number, cz: number, lod = 0, collider = false) => {
        const started = performance.now();
        const data = await workers.run({ cx, cz, lod, collider });
        return {
          cx: data.cx,
          cz: data.cz,
          lod: data.lod,
          side: data.side,
          vertices: data.positions.length / 3,
          minY: data.minY,
          maxY: data.maxY,
          colliderHeights: data.colliderHeights?.length ?? 0,
          // The worker's corner height against the main thread's terrain.
          cornerY: data.positions[1],
          expectedCornerY: world.terrain.height(data.originX, data.originZ),
          buildMs: data.buildMs,
          roundTripMs: performance.now() - started,
        };
      },
      stats: () => workers.stats(),
    });
    return () => {
      removeDebug();
      workers.dispose();
    };
  }, [world]);
  return null;
}
