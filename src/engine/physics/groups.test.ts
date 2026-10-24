import { describe, expect, it } from 'vitest';
import { COLLISION, collisionGroups, groupsInteract, queryGroups } from './groups';

describe('collision groups', () => {
  it('packs memberships into the high 16 bits and the filter into the low 16', () => {
    expect(collisionGroups(['WORLD_STATIC'], ['PLAYER'])).toBe(0x0001_0004);
    expect(collisionGroups(['RAYCAST_ONLY'], 'all')).toBe(0x0040_ffff);
  });

  it('lets the player collide with the static world, and static never with static', () => {
    expect(groupsInteract(COLLISION.player, COLLISION.worldStatic)).toBe(true);
    expect(groupsInteract(COLLISION.worldStatic, COLLISION.worldStatic)).toBe(false);
    expect(groupsInteract(COLLISION.player, COLLISION.worldDynamic)).toBe(true);
  });

  it('keeps bodies out of raycast-only colliders while queries still hit them', () => {
    expect(groupsInteract(COLLISION.player, COLLISION.raycastOnly)).toBe(false);
    expect(groupsInteract(COLLISION.worldDynamic, COLLISION.raycastOnly)).toBe(false);
    expect(groupsInteract(queryGroups(['RAYCAST_ONLY']), COLLISION.raycastOnly)).toBe(true);
  });

  it('lets triggers sense players and creatures only', () => {
    expect(groupsInteract(COLLISION.trigger, COLLISION.player)).toBe(true);
    expect(groupsInteract(COLLISION.trigger, COLLISION.creature)).toBe(true);
    expect(groupsInteract(COLLISION.trigger, COLLISION.worldStatic)).toBe(false);
  });

  it('builds queries that hit exactly the listed groups', () => {
    const sight = queryGroups(['WORLD_STATIC', 'PLAYER']);
    expect(groupsInteract(sight, COLLISION.worldStatic)).toBe(true);
    expect(groupsInteract(sight, COLLISION.player)).toBe(true);
    expect(groupsInteract(sight, COLLISION.trigger)).toBe(false);
  });
});
