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
 * False once the world holding `object` (a collider or a rigid body) was freed: its set's wasm
 * handle is gone and any call on it throws. @react-three/rapier frees its world in `<Physics>`'s
 * cleanup, which React runs before its children's, so a child's teardown (parking a pooled
 * collider, removing a body) must check this first. Checked without touching the world: asking the
 * world (`getCollider`) would make @react-three/rapier's proxy build a fresh one. Reads Rapier's
 * private `colliderSet` (rapier3d-compat 0.19.2: both colliders and bodies keep it).
 */
export function isLive(object: { readonly handle: number }): boolean {
  const set = (object as { readonly colliderSet?: { readonly raw?: unknown } }).colliderSet;
  return set?.raw != null;
}

/**
 * Removes colliders this code created, but only from the world that still holds them.
 * @react-three/rapier frees its world before child effects clean up, and its world proxy then
 * lazily creates a fresh one; a removal there would hit a different (empty) world.
 */
export function removeColliders(world: PhysicsWorld, colliders: readonly Collider[]): void {
  for (const collider of colliders) {
    if (!isLive(collider)) continue;
    if (world.getCollider(collider.handle) === collider) world.removeCollider(collider, false);
  }
}
