import type { SurfaceId } from '@content/world/surfaces';
import { DEFAULT_SURFACE } from '@content/world/surfaces';

/**
 * Which surface each walkable collider is (GDD §7.4), by Rapier collider handle. Whoever builds
 * colliders registers them (the level now, terrain chunks and POIs later); the player reads it
 * for footsteps and noise. One per running game.
 */
export type SurfaceMap = {
  set(handle: number, surface: SurfaceId): void;
  delete(handle: number): void;
  /** The collider's surface, or the default for unknown colliders (crates, props). */
  get(handle: number | null): SurfaceId;
};

export function createSurfaceMap(): SurfaceMap {
  const surfaces = new Map<number, SurfaceId>();
  return {
    set: (handle, surface) => {
      surfaces.set(handle, surface);
    },
    delete: (handle) => {
      surfaces.delete(handle);
    },
    get: (handle) =>
      handle === null ? DEFAULT_SURFACE : (surfaces.get(handle) ?? DEFAULT_SURFACE),
  };
}
