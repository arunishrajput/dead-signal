import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { RapierModule } from '@engine/physics/rapier';
import type { GameEventBus } from '@game/events';
import type { SurfaceMap } from '@game/world/surface-map';
import type { PlayerBody } from './body';
import type { FallStep, Vec2 } from './movement';
import {
  accelerate,
  canSprint,
  clipVelocity,
  fall,
  jumpSpeed,
  tickJump,
  topSpeed,
  worldMove,
} from './movement';
import type { PlayerSim } from './player-sim';
import { canSprintWith, tickStamina } from './stamina';

type ControllerDeps = {
  readonly sim: PlayerSim;
  readonly body: PlayerBody;
  readonly tuning: PlayerTuning;
  readonly rapier: RapierModule;
  readonly surfaces: SurfaceMap;
  readonly events: GameEventBus;
};

const DEG = Math.PI / 180;
/**
 * A grounded move still goes this far down. Rapier 0.19's snap-to-ground only engages on a strictly
 * downward move (without it the player floats up to 7 cm and turns airborne down slopes), while a
 * 1 cm probe already defeats autostep on single ledges (ARCHITECTURE §12).
 */
const GROUND_PROBE_M = 0.001;
/** Contacts whose normal points down at least this much are ceilings. */
const CEILING_NORMAL_Y = 0.5;

type Collision = NonNullable<ReturnType<PlayerBody['controller']['computedCollision']>>;

/**
 * The character controller (fixed phase, before `physics.step`): stance, acceleration, jumping
 * with coyote time and buffering, gravity, then one KCC move with autostep, slope limits and
 * snap-to-ground (ARCHITECTURE §12–13, GDD §7.1).
 *
 * Rapier KCC subtleties, found with a headless repro (ARCHITECTURE §12): a capsule climbs a step
 * over several frames, riding up the step's edge, so only contacts above the step height may clip
 * the velocity (clipping on every riser contact stalls on stairs); and grounded moves need a tiny
 * downward probe (see GROUND_PROBE_M).
 */
export function createControllerSystem(deps: ControllerDeps): System {
  const { sim, body, tuning, rapier, surfaces, events } = deps;
  const wish: Vec2 = { x: 0, y: 0 };
  const step: FallStep = { dy: 0, vy: 0 };
  const desired = { x: 0, y: 0, z: 0 };
  let collision: Collision | undefined;
  const { controller, collider } = body;

  return {
    id: 'player.controller',
    phase: 'fixed',
    // Before physics.step (order 0), which applies the kinematic move.
    order: -10,
    enabled: true,
    update: (_, dtS) => {
      const { move, jump } = tuning;
      sim.prevFeet.copy(sim.feet);
      sim.landedSpeedMps = 0;
      sim.jumped = false;

      // Crouching is instant; standing up waits for headroom (the tunnel test).
      if (sim.wantsCrouch && sim.stance === 'standing') {
        body.setStance('crouching');
        sim.stance = 'crouching';
      } else if (!sim.wantsCrouch && sim.stance === 'crouching' && body.canStand(sim.feet)) {
        body.setStance('standing');
        sim.stance = 'standing';
      }

      sim.sprinting =
        sim.sprintRequested &&
        canSprint(sim.stance, sim.move.y, move) &&
        canSprintWith(sim.stamina);
      tickStamina(sim.stamina, sim.sprinting, dtS, tuning.stamina);
      worldMove(sim.move, sim.yawRad, wish);
      const speed = topSpeed(sim.stance, sim.sprinting, move);
      wish.x *= speed;
      wish.y *= speed;
      const hasInput = sim.move.x !== 0 || sim.move.y !== 0;
      accelerate(sim.velocity, wish, sim.grounded, hasInput, move, dtS);

      const wasGrounded = sim.grounded;
      const jumpNow = tickJump(sim.jump, sim.grounded, jump.coyoteS, dtS);
      if (jumpNow && sim.stance === 'standing') {
        sim.vy = jumpSpeed(jump.apexM, tuning.gravityMps2);
        sim.grounded = false;
        sim.jumped = true;
      }
      let dy: number;
      if (sim.grounded) {
        sim.vy = 0;
        dy = -GROUND_PROBE_M;
      } else {
        fall(sim.vy, tuning.gravityMps2, tuning.maxFallMps, dtS, step);
        dy = step.dy;
        sim.vy = step.vy;
      }

      desired.x = sim.velocity.x * dtS;
      desired.y = dy;
      desired.z = sim.velocity.y * dtS;
      controller.computeColliderMovement(
        collider,
        desired,
        rapier.QueryFilterFlags.EXCLUDE_SENSORS,
        body.obstacles,
      );
      const moved = controller.computedMovement();
      // Rising is never grounded (the first jump step still touches the floor).
      sim.grounded = sim.vy <= 0 && controller.computedGrounded();
      sim.feet.x += moved.x;
      sim.feet.y += moved.y;
      sim.feet.z += moved.z;
      sim.groundSpeedMps = Math.hypot(moved.x, moved.z) / dtS;
      body.body.setNextKinematicTranslation(sim.feet);

      const groundMinY = Math.cos(tuning.body.maxSlopeDeg * DEG);
      // Contacts at or below this height are steps the controller climbs, not walls.
      const wallFromY = sim.feet.y + tuning.body.stepM + tuning.body.skinM;
      sim.groundCollider = null;
      for (let i = 0, n = controller.numComputedCollisions(); i < n; i++) {
        const hit = controller.computedCollision(i, collision);
        if (!hit) continue;
        collision = hit;
        const normal = hit.normal1;
        if (normal.y >= groundMinY) {
          if (hit.collider) sim.groundCollider = hit.collider.handle;
        } else if (normal.y <= -CEILING_NORMAL_Y) {
          if (sim.vy > 0) sim.vy = 0;
        } else if (hit.witness1.y > wallFromY) {
          clipVelocity(sim.velocity, normal.x, normal.z);
        }
      }

      if (sim.grounded) {
        sim.groundCollider ??= body.groundBelow(sim.feet);
        sim.surface = surfaces.get(sim.groundCollider);
      }

      if (sim.jumped) {
        events.emit('player:jumped', { pos: { x: sim.feet.x, y: sim.feet.y, z: sim.feet.z } });
      } else if (sim.grounded && !wasGrounded) {
        sim.landedSpeedMps = Math.max(0, -sim.vy);
        sim.vy = 0;
        events.emit('player:landed', {
          pos: { x: sim.feet.x, y: sim.feet.y, z: sim.feet.z },
          fallSpeedMps: sim.landedSpeedMps,
          surface: sim.surface,
        });
      }
    },
  };
}
