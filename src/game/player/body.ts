import type { PlayerTuning } from '@content/tuning/player';
import { COLLISION, queryGroups } from '@engine/physics/groups';
import type { Collider, PhysicsWorld, RapierModule } from '@engine/physics/rapier';
import { isLive } from '@engine/physics/rapier';
import type { Vector3 } from 'three/webgpu';
import type { Stance } from './movement';
import { capsuleFor } from './movement';

type CharacterController = ReturnType<PhysicsWorld['createCharacterController']>;
type RigidBody = ReturnType<PhysicsWorld['createRigidBody']>;

export type PlayerBody = {
  readonly body: RigidBody;
  readonly collider: Collider;
  readonly controller: CharacterController;
  /** What the player bumps into: the static and dynamic world and interactables. */
  readonly obstacles: number;
  /** Resizes the capsule, keeping the feet in place. */
  setStance(stance: Stance): void;
  /**
   * How far the capsule at `feet` can drop before it is a skin's width above walkable ground, or
   * null when there's none within `maxM` (the controller's own snap-to-ground).
   */
  groundGap(feet: Vector3, maxM: number): number | null;
  /** True when a standing capsule at `feet` would be free (the crouch → stand ceiling check). */
  canStand(feet: Vector3): boolean;
  /**
   * The collider just below `feet` (a short ray), for when the controller counts as grounded
   * without a ground contact: Rapier reports grounded up to skin + 5 cm above the floor.
   */
  groundBelow(feet: Vector3): number | null;
  /**
   * How far a head-sized sphere at `from` can move along the horizontal direction (dirX, dirZ)
   * before touching something, up to `maxM` (the lean collision check).
   */
  headClearance(from: Vector3, dirX: number, dirZ: number, maxM: number, radiusM: number): number;
  /** Moves the body instantly (no sweep), e.g. a teleport. */
  teleport(feet: Vector3): void;
  dispose(): void;
};

const DEG = Math.PI / 180;
const IDENTITY = { x: 0, y: 0, z: 0, w: 1 };
// The stand-up test uses a slightly thinner capsule lifted off the floor, so touching a wall or
// standing on the ground doesn't count as blocked; it still sees a ceiling 3 cm above head height.
const STAND_CHECK_SHRINK_M = 0.02;
const STAND_CHECK_LIFT_M = 0.05;
// The ground ray starts a little above the feet and reaches past Rapier's grounded range.
const GROUND_RAY_FROM_M = 0.1;
const GROUND_RAY_LENGTH_M = 0.25;

/**
 * The player's Rapier body (ARCHITECTURE §12): a kinematic position-based rigid body with a
 * capsule collider, moved by Rapier's kinematic character controller (KCC) with autostep, slope
 * limits and snap-to-ground from the GDD §7.1 body tuning. The rigid body lets the KCC push crates.
 */
export function createPlayerBody(
  world: PhysicsWorld,
  rapier: RapierModule,
  tuning: PlayerTuning,
  feet: Vector3,
): PlayerBody {
  const { body: b } = tuning;
  const standing = capsuleFor('standing', b);
  const body = world.createRigidBody(
    rapier.RigidBodyDesc.kinematicPositionBased().setTranslation(feet.x, feet.y, feet.z),
  );
  const collider = world.createCollider(
    rapier.ColliderDesc.capsule(standing.halfHeight, b.radiusM)
      .setTranslation(0, standing.centerY, 0)
      .setCollisionGroups(COLLISION.player),
    body,
  );

  const controller = world.createCharacterController(b.skinM);
  controller.setUp({ x: 0, y: 1, z: 0 });
  controller.setMaxSlopeClimbAngle(b.maxSlopeDeg * DEG);
  // Steeper than the climb limit, the player slides down instead of standing on it.
  controller.setMinSlopeSlideAngle(b.maxSlopeDeg * DEG);
  controller.enableAutostep(b.stepM, b.stepMinWidthM, false);
  // Rapier's snap-to-ground only engages on downward moves, which make the KCC hiccup on flat
  // ground; the controller snaps with groundGap() instead.
  controller.disableSnapToGround();
  controller.setSlideEnabled(true);
  controller.setApplyImpulsesToDynamicBodies(true);
  controller.setCharacterMass(b.massKg);

  const obstacles = queryGroups(['WORLD_STATIC', 'WORLD_DYNAMIC', 'INTERACTABLE']);
  const standShape = new rapier.Capsule(standing.halfHeight, b.radiusM - STAND_CHECK_SHRINK_M);
  const crouching = capsuleFor('crouching', b);
  const shapes = {
    standing: new rapier.Capsule(standing.halfHeight, b.radiusM),
    crouching: new rapier.Capsule(crouching.halfHeight, b.radiusM),
  };
  let stanceNow: Stance = 'standing';
  const down = { x: 0, y: -1, z: 0 };
  const probe = { x: 0, y: 0, z: 0 };
  const groundRay = new rapier.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
  let head = new rapier.Ball(0.1);
  const headVelocity = { x: 0, y: 0, z: 0 };

  return {
    body,
    collider,
    controller,
    obstacles,
    setStance: (stance) => {
      stanceNow = stance;
      const size = capsuleFor(stance, b);
      collider.setHalfHeight(size.halfHeight);
      collider.setTranslationWrtParent({ x: 0, y: size.centerY, z: 0 });
    },
    canStand: (at) => {
      probe.x = at.x;
      probe.y = at.y + standing.centerY + STAND_CHECK_LIFT_M;
      probe.z = at.z;
      const hit = world.intersectionWithShape(
        probe,
        IDENTITY,
        standShape,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        obstacles,
        collider,
        body,
      );
      return hit === null;
    },
    groundGap: (at, maxM) => {
      probe.x = at.x;
      probe.y = at.y + capsuleFor(stanceNow, b).centerY;
      probe.z = at.z;
      const hit = world.castShape(
        probe,
        IDENTITY,
        down,
        shapes[stanceNow],
        b.skinM,
        maxM,
        false,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        obstacles,
        collider,
        body,
      );
      return hit ? hit.time_of_impact : null;
    },
    groundBelow: (at) => {
      groundRay.origin = { x: at.x, y: at.y + GROUND_RAY_FROM_M, z: at.z };
      const hit = world.castRay(
        groundRay,
        GROUND_RAY_LENGTH_M,
        true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        obstacles,
        collider,
        body,
      );
      return hit ? hit.collider.handle : null;
    },
    headClearance: (from, dirX, dirZ, maxM, radiusM) => {
      if (head.radius !== radiusM) head = new rapier.Ball(radiusM);
      headVelocity.x = dirX;
      headVelocity.z = dirZ;
      const hit = world.castShape(
        from,
        IDENTITY,
        headVelocity,
        head,
        0,
        maxM,
        true,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        obstacles,
        collider,
        body,
      );
      return hit ? hit.time_of_impact : maxM;
    },
    teleport: (at) => {
      body.setTranslation(at, true);
      body.setNextKinematicTranslation(at);
    },
    dispose: () => {
      // Same guard as removeColliders: the world may already be freed and replaced.
      if (!isLive(body) || world.getRigidBody(body.handle) !== body) return;
      world.removeCharacterController(controller);
      world.removeRigidBody(body);
    },
  };
}
