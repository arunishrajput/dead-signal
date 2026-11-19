/**
 * Collision groups (ARCHITECTURE §12). Rapier packs a collider's groups into 32 bits: the high 16
 * are the groups it belongs to, the low 16 the groups it interacts with. Two colliders interact
 * only when each one's filter contains a group the other belongs to.
 */
export const GROUP_BITS = {
  WORLD_STATIC: 0,
  WORLD_DYNAMIC: 1,
  PLAYER: 2,
  CREATURE: 3,
  INTERACTABLE: 4,
  TRIGGER: 5,
  /** Hit by queries only (sight lines, interaction rays), never by bodies. */
  RAYCAST_ONLY: 6,
} as const;
export type CollisionGroup = keyof typeof GROUP_BITS;

const ALL = 0xffff;

function mask(groups: readonly CollisionGroup[]): number {
  let bits = 0;
  for (const group of groups) bits |= 1 << GROUP_BITS[group];
  return bits;
}

/** Rapier `InteractionGroups` from membership and filter lists. */
export function collisionGroups(
  memberships: readonly CollisionGroup[],
  filter: readonly CollisionGroup[] | 'all',
): number {
  const filterBits = filter === 'all' ? ALL : mask(filter);
  // `>>> 0` keeps the packed value unsigned (bit 31 set reads as a negative int32 otherwise).
  return ((mask(memberships) << 16) | filterBits) >>> 0;
}

/** For ray and shape queries: matches every collider that belongs to one of `hit`. */
export function queryGroups(hit: readonly CollisionGroup[]): number {
  return ((ALL << 16) | mask(hit)) >>> 0;
}

/** True when colliders with these packed groups would interact (Rapier's rule). */
export function groupsInteract(a: number, b: number): boolean {
  return ((a >>> 16) & b & ALL) !== 0 && ((b >>> 16) & a & ALL) !== 0;
}

const SOLID: readonly CollisionGroup[] = ['WORLD_STATIC', 'WORLD_DYNAMIC', 'PLAYER', 'CREATURE'];

/** The standard collider presets. */
export const COLLISION = {
  worldStatic: collisionGroups(
    ['WORLD_STATIC'],
    ['WORLD_DYNAMIC', 'PLAYER', 'CREATURE', 'INTERACTABLE'],
  ),
  worldDynamic: collisionGroups(['WORLD_DYNAMIC'], [...SOLID, 'INTERACTABLE']),
  player: collisionGroups(['PLAYER'], ['WORLD_STATIC', 'WORLD_DYNAMIC', 'INTERACTABLE', 'TRIGGER']),
  creature: collisionGroups(
    ['CREATURE'],
    ['WORLD_STATIC', 'WORLD_DYNAMIC', 'INTERACTABLE', 'TRIGGER'],
  ),
  interactable: collisionGroups(['INTERACTABLE'], SOLID),
  trigger: collisionGroups(['TRIGGER'], ['PLAYER', 'CREATURE']),
  // P17.1: stops the player only (a flight of steps under water); creatures and queries for the
  // static world pass it (creatures list WORLD_DYNAMIC, but its filter names only the player).
  playerOnly: collisionGroups(['WORLD_DYNAMIC'], ['PLAYER']),
  // Its filter is "all", but no body lists RAYCAST_ONLY in its own filter, so only queries hit it.
  raycastOnly: collisionGroups(['RAYCAST_ONLY'], 'all'),
} as const;
