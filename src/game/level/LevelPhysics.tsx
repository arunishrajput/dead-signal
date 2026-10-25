import type { LevelDef } from '@content/schemas/level.schema';
import { exposeDebug } from '@engine/debug/ds';
import type { SurfaceMap } from '@game/world/surface-map';
import { useRapier } from '@react-three/rapier';
import { useEffect } from 'react';
import { buildLevelColliders } from './colliders';

/** Rays for `castDown` start this high and reach this far. */
const CAST_FROM_Y = 100;
const CAST_RANGE_M = 200;

type LevelPhysicsProps = {
  readonly level: LevelDef;
  /** Where the level registers its colliders' surfaces. */
  readonly surfaces: SurfaceMap;
  /** The colliders exist (Rapier's WASM has loaded): the world is playable. */
  readonly onReady: () => void;
};

/**
 * Builds the level's static colliders and exposes `__DS__.level`: its id, its markers and
 * `castDown(x, z)` → `{ y, surface }` (the top surface under a point), for tests and debugging.
 */
export function LevelPhysics({ level, surfaces, onReady }: LevelPhysicsProps): null {
  const { world, rapier } = useRapier();

  useEffect(() => {
    const colliders = buildLevelColliders(world, rapier, level, surfaces);
    const ray = new rapier.Ray({ x: 0, y: CAST_FROM_Y, z: 0 }, { x: 0, y: -1, z: 0 });
    const removeDebug = exposeDebug('level', {
      id: level.id,
      markers: level.markers,
      castDown: (x: number, z: number) => {
        ray.origin = { x, y: CAST_FROM_Y, z };
        const hit = world.castRay(ray, CAST_RANGE_M, true);
        if (!hit) return null;
        return {
          y: CAST_FROM_Y - hit.timeOfImpact,
          surface: surfaces.get(hit.collider.handle, x, z),
        };
      },
    });
    onReady();
    return () => {
      removeDebug();
      colliders.dispose();
    };
  }, [world, rapier, level, surfaces, onReady]);

  return null;
}
