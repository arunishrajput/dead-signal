/**
 * Walkable surface kinds (GDD §7.4). Colliders carry one, so footsteps (P2.6, audio in P9) and
 * movement noise (P2.4) know what the player stands on.
 */
export const SURFACES = [
  'stone',
  'dirt',
  'grass',
  'gravel',
  'mud',
  'wood',
  'tin',
  'glass',
  'puddle',
  'carpet',
] as const;
export type SurfaceId = (typeof SURFACES)[number];

/** For colliders that don't say. */
export const DEFAULT_SURFACE: SurfaceId = 'stone';
