import type { RapierContext } from '@react-three/rapier';

/**
 * Rapier's types, taken from @react-three/rapier's context: `@dimforge/rapier3d-compat` is only a
 * transitive dependency, so it isn't importable from our code under pnpm.
 */
export type RapierModule = RapierContext['rapier'];
export type PhysicsWorld = RapierContext['world'];
export type Collider = ReturnType<PhysicsWorld['createCollider']>;
export type ColliderDesc = Parameters<PhysicsWorld['createCollider']>[0];

/**
 * Removes colliders this code created, but only from the world that still holds them.
 * @react-three/rapier frees its world before child effects clean up, and its world proxy then
 * lazily creates a fresh one; a removal there would hit a different (empty) world.
 */
export function removeColliders(world: PhysicsWorld, colliders: readonly Collider[]): void {
  for (const collider of colliders) {
    if (world.getCollider(collider.handle) === collider) world.removeCollider(collider, false);
  }
}
