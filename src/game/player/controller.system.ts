import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { RapierModule } from '@engine/physics/rapier';
import type { GameEventBus } from '@game/events';
import type { GroundGate } from '@game/world/ground-gate';
import { createGroundGate } from '@game/world/ground-gate';
import type { SurfaceMap } from '@game/world/surface-map';
import type { PlayerBody } from './body';
import { footfallsBetween, strideLengthM } from './camera';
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
import type { PlayerFx } from './player-fx';
import type { PlayerSim } from './player-sim';
import { canSprintWith, tickStamina } from './stamina';

type ControllerDeps = {
  readonly sim: PlayerSim;
  readonly body: PlayerBody;
  readonly tuning: PlayerTuning;
  readonly rapier: RapierModule;
  readonly surfaces: SurfaceMap;
  readonly events: GameEventBus;
  /** Whether a collider exists under a point yet (streamed terrain); default: always. */
  readonly ground?: GroundGate;
  /** A wound's limp and slower stamina (P14.2b). */
  readonly fx?: PlayerFx;
};

const DEG = Math.PI / 180;
/** Ground gaps below this are left alone (closing them only makes the KCC chatter). */
const SNAP_MIN_GAP_M = 0.002;
/** Contacts whose normal points down at least this much are ceilings. */
const CEILING_NORMAL_Y = 0.5;

type Collision = NonNullable<ReturnType<PlayerBody['controller']['computedCollision']>>;

/**
 * The character controller (fixed phase, before `physics.step`): stance, acceleration, jumping
 * with coyote time and buffering, gravity, then one KCC move with autostep, slope limits and
 * snap-to-ground (ARCHITECTURE §12–13, GDD §7.1).
 *
 * Rapier KCC subtleties, found with headless repros (ARCHITECTURE §12): any downward component in
 * a grounded move makes the KCC hiccup on flat ground (1–10 mm pops, up to 15% lost distance), so
 * grounded moves are purely horizontal and the controller snaps to the ground itself afterwards
 * (Rapier's own snap needs a downward move). A capsule climbs a step over several frames, riding
 * up its edge, so the snap skips moves that went up, and only contacts above the step height may
 * clip the velocity.
 */
export function createControllerSystem(deps: ControllerDeps): System {
  const { sim, body, tuning, rapier, surfaces, events, fx } = deps;
  const ground = deps.ground ?? createGroundGate();
  const wish: Vec2 = { x: 0, y: 0 };
  const step: FallStep = { dy: 0, vy: 0 };
  const desired = { x: 0, y: 0, z: 0 };
  const rung = { x: 0, y: 0, z: 0 };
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
      sim.prevStepPhase = sim.stepPhase;
      sim.landedSpeedMps = 0;
      sim.jumped = false;

      // On a ladder (P17.4): forward climbs, back goes down; no gravity, no KCC move. Off at the
      // foot; the top's event once (the story takes it from there).
      const climb = fx?.climb;
      if (climb) {
        climb.h = Math.min(climb.topM, climb.h + sim.move.y * climb.mps * dtS);
        if (climb.h >= climb.topM && !climb.top) {
          climb.top = true;
          events.emit('ladder:top', {});
        }
        const off = climb.h <= 0;
        climb.place(Math.max(0, climb.h), rung);
        sim.feet.set(rung.x, rung.y, rung.z);
        body.teleport(sim.feet);
        sim.velocity.x = 0;
        sim.velocity.y = 0;
        sim.vy = 0;
        sim.groundSpeedMps = 0;
        if (off && fx) {
          fx.climb = null;
          events.emit('ladder:left', { at: 'foot' });
        }
        return;
      }

      // Safety hold: nothing to stand on yet (a spawn or teleport into a chunk whose collider is
      // still streaming). Stay put, at rest, until it exists.
      sim.held = !ground.ready(sim.feet.x, sim.feet.z);
      if (sim.held) {
        sim.velocity.x = 0;
        sim.velocity.y = 0;
        sim.vy = 0;
        sim.groundSpeedMps = 0;
        return;
      }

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
      tickStamina(sim.stamina, sim.sprinting, dtS, tuning.stamina, fx?.regenScale ?? 1);
      worldMove(sim.move, sim.yawRad, wish);
      const speed =
        topSpeed(sim.stance, sim.sprinting, move) * (fx ? fx.speedScale * fx.storySlow : 1);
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
      let dy = 0;
      if (sim.grounded) {
        sim.vy = 0;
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
      sim.feet.x += moved.x;
      sim.feet.y += moved.y;
      sim.feet.z += moved.z;
      if (sim.vy > 0) {
        // Rising is never grounded (the first jump step still touches the floor).
        sim.grounded = false;
      } else if (wasGrounded && !sim.jumped) {
        if (moved.y > 0) {
          // Stepping up stairs or walking up a slope: still on the ground.
          sim.grounded = true;
        } else {
          // Snap down slopes, stairs and small drops; a bigger gap is a fall.
          const gap = body.groundGap(sim.feet, tuning.body.snapToGroundM);
          if (gap !== null && gap > SNAP_MIN_GAP_M) sim.feet.y -= gap;
          sim.grounded = gap !== null;
        }
      } else {
        sim.grounded = controller.computedGrounded();
      }
      sim.groundSpeedMps = Math.hypot(moved.x, moved.z) / dtS;
      if (sim.grounded) {
        const stride = strideLengthM(sim.groundSpeedMps, sim.stance, move, tuning.strideM);
        sim.stepPhase += (sim.groundSpeedMps * dtS) / stride;
      }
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
        sim.surface = surfaces.get(sim.groundCollider, sim.feet.x, sim.feet.z);
      }

      // Footfalls (P2.6): one per stride crossed this step, on alternating feet.
      const footfalls = footfallsBetween(sim.prevStepPhase, sim.stepPhase);
      for (let n = 0; n < footfalls; n++) {
        const index = Math.floor(sim.prevStepPhase) + 1 + n;
        events.emit('player:footstep', {
          pos: { x: sim.feet.x, y: sim.feet.y, z: sim.feet.z },
          surface: sim.surface,
          speedMps: sim.groundSpeedMps,
          foot: index % 2 === 0 ? 'left' : 'right',
        });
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
