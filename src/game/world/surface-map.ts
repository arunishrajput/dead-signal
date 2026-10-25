import type { SurfaceId } from '@content/world/surfaces';
import { DEFAULT_SURFACE } from '@content/world/surfaces';

/** A collider whose surface varies with position (terrain: grass here, mud by the river). */
export type SurfaceResolver = (x: number, z: number) => SurfaceId;

/**
 * Which surface each walkable collider is (GDD §7.4), by Rapier collider handle. Whoever builds
 * colliders registers them (the level, terrain chunks, POIs later), with a fixed surface or a
 * resolver by position; the player reads it for footsteps and noise. One per running game.
 */
export type SurfaceMap = {
  set(handle: number, surface: SurfaceId | SurfaceResolver): void;
  delete(handle: number): void;
  /** The surface at (x, z) on the collider, or the default for unknown colliders (crates). */
  get(handle: number | null, x?: number, z?: number): SurfaceId;
};

export function createSurfaceMap(): SurfaceMap {
  const surfaces = new Map<number, SurfaceId | SurfaceResolver>();
  return {
    set: (handle, surface) => {
      surfaces.set(handle, surface);
    },
    delete: (handle) => {
      surfaces.delete(handle);
    },
    get: (handle, x = 0, z = 0) => {
      const surface = handle === null ? undefined : surfaces.get(handle);
      if (surface === undefined) return DEFAULT_SURFACE;
      return typeof surface === 'function' ? surface(x, z) : surface;
    },
  };
}
