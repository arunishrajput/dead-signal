import type { LevelDef } from '@content/schemas/level.schema';
import type { SurfaceId } from '@content/world/surfaces';
import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import { hillsGrid, levelSolids } from './geometry';

export type LevelColliders = {
  /** The surface a level collider was built with (undefined for other colliders). */
  surfaceOf(handle: number): SurfaceId | undefined;
  readonly count: number;
  dispose(): void;
};

const DEG = Math.PI / 180;

/**
 * Builds the level's static colliders straight on the Rapier world: one fixed collider per solid,
 * no rigid body and no React component each. Each one remembers its surface by handle (P2.4
 * footsteps and noise read it).
 */
export function buildLevelColliders(
  world: PhysicsWorld,
  rapier: RapierModule,
  level: LevelDef,
): LevelColliders {
  const surfaces = new Map<number, SurfaceId>();
  const colliders: Collider[] = [];
  const add = (desc: InstanceType<RapierModule['ColliderDesc']>, surface: SurfaceId): void => {
    desc.setCollisionGroups(COLLISION.worldStatic);
    const collider = world.createCollider(desc);
    colliders.push(collider);
    surfaces.set(collider.handle, surface);
  };

  const { boxes, wedges, hills } = levelSolids(level);
  for (const box of boxes) {
    const half = box.yawDeg * DEG * 0.5;
    add(
      rapier.ColliderDesc.cuboid(box.size[0] / 2, box.size[1] / 2, box.size[2] / 2)
        .setTranslation(box.center[0], box.center[1], box.center[2])
        .setRotation({ x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) }),
      box.surface,
    );
  }
  for (const wedge of wedges) {
    const desc = rapier.ColliderDesc.convexHull(wedge.corners);
    if (!desc) throw new Error('[level] degenerate ramp: convex hull failed');
    add(desc, wedge.surface);
  }
  for (const def of hills) {
    const grid = hillsGrid(def);
    add(
      rapier.ColliderDesc.heightfield(grid.nrows, grid.ncols, grid.heights, {
        x: def.size[0],
        y: 1,
        z: def.size[1],
      }).setTranslation(def.center[0], def.center[1], def.center[2]),
      def.surface,
    );
  }

  return {
    surfaceOf: (handle) => surfaces.get(handle),
    count: colliders.length,
    dispose: () => {
      removeColliders(world, colliders);
      colliders.length = 0;
      surfaces.clear();
    },
  };
}
