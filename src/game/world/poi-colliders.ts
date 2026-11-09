import { COLLISION } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive, removeColliders } from '@engine/physics/rapier';
import type { PlacedCollider } from '@game/buildings/kit-colliders';
import type { SurfaceMap } from './surface-map';

/**
 * One POI's colliders on the static world (P10.3, ARCHITECTURE §10.4, §12): a Rapier cuboid per
 * box of its build (walls, slabs, roofs, stairs, props), each registering its surface. Created the
 * first time the POI goes near, then **parked** (moved `parkDropM` straight down, out of
 * everyone's way) when it leaves and put back when it returns: like the terrain's heightfields
 * they are never removed in play, because Rapier 0.19.2 corrupts its state when colliders are
 * removed while the world runs. Only `dispose` (unmount) removes them.
 */
export type PoiColliders = {
  /** Creates the colliders the first time; puts parked ones back. */
  activate(): void;
  /** Moves them below the world (no-op unless active). */
  park(): void;
  readonly state: 'none' | 'active' | 'parked';
  /** Colliders in place (0 before the first activation and while parked). */
  readonly active: number;
  readonly parked: number;
  /** True for a handle of one of these colliders. */
  owns(handle: number): boolean;
  dispose(): void;
};

export function createPoiColliders(options: {
  readonly world: PhysicsWorld;
  readonly rapier: RapierModule;
  readonly surfaces: SurfaceMap;
  /** World-space boxes (`PoiBuild.colliders`, props' bounds swapped in). */
  readonly boxes: readonly PlacedCollider[];
  readonly parkDropM: number;
}): PoiColliders {
  const { world, rapier, surfaces, boxes, parkDropM } = options;
  const colliders: Collider[] = [];
  const handles = new Set<number>();
  let state: PoiColliders['state'] = 'none';
  const t = { x: 0, y: 0, z: 0 };

  const moveAll = (dropM: number): void => {
    for (let i = 0; i < colliders.length; i++) {
      const box = boxes[i];
      if (!box) continue;
      t.x = box.center[0];
      t.y = box.center[1] - dropM;
      t.z = box.center[2];
      const collider = colliders[i];
      if (collider && isLive(collider)) collider.setTranslation(t);
    }
  };

  return {
    activate() {
      if (state === 'active') return;
      if (state === 'none') {
        for (const box of boxes) {
          const [x, y, z, w] = box.rotation;
          const c = world.createCollider(
            rapier.ColliderDesc.cuboid(box.half[0], box.half[1], box.half[2])
              .setTranslation(box.center[0], box.center[1], box.center[2])
              .setRotation({ x, y, z, w })
              .setCollisionGroups(COLLISION.worldStatic),
          );
          surfaces.set(c.handle, box.surface);
          handles.add(c.handle);
          colliders.push(c);
        }
      } else {
        moveAll(0);
      }
      state = 'active';
    },
    park() {
      if (state !== 'active') return;
      moveAll(parkDropM);
      state = 'parked';
    },
    get state() {
      return state;
    },
    get active() {
      return state === 'active' ? colliders.length : 0;
    },
    get parked() {
      return state === 'parked' ? colliders.length : 0;
    },
    owns: (handle) => handles.has(handle),
    dispose() {
      for (const c of colliders) surfaces.delete(c.handle);
      removeColliders(world, colliders);
      colliders.length = 0;
      handles.clear();
      state = 'none';
    },
  };
}
