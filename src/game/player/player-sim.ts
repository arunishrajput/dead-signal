import type { LevelDef } from '@content/schemas/level.schema';
import type { PlayerTuning } from '@content/tuning/player';
import type { SurfaceId } from '@content/world/surfaces';
import { DEFAULT_SURFACE } from '@content/world/surfaces';
import { Vector3 } from 'three/webgpu';
import type { JumpTimers, Stance, Vec2 } from './movement';
import type { Stamina } from './stamina';
import { createStamina } from './stamina';

/**
 * The player's hot simulation state (ARCHITECTURE §7): owned and mutated by the player systems,
 * read by others through it, never mirrored into React or zustand per frame.
 */
export type PlayerSim = {
  /** Feet position after the latest fixed step, and the one before (the camera interpolates). */
  readonly feet: Vector3;
  readonly prevFeet: Vector3;
  /** Horizontal velocity (world x, z) and vertical speed, in m/s. */
  readonly velocity: Vec2;
  vy: number;
  /** View angles: yaw about +y (0 faces −z, positive turns left), pitch up positive. */
  yawRad: number;
  pitchRad: number;
  /** Move input in the unit disk (+x right, +y forward), written by the intent system. */
  readonly move: Vec2;
  sprintRequested: boolean;
  sprinting: boolean;
  /** Toggle-mode sprint latch (settings: toggleSprint). */
  sprintLatched: boolean;
  wantsCrouch: boolean;
  stance: Stance;
  grounded: boolean;
  readonly jump: JumpTimers;
  /** Handle of the collider under the feet (null in the air). */
  groundCollider: number | null;
  /** What the feet are on (the last ground's surface while airborne). */
  surface: SurfaceId;
  /** Horizontal speed actually moved over the last fixed step (walls and steps included). */
  groundSpeedMps: number;
  /**
   * Steps taken (integers are footfalls), advanced by distance over stride length while
   * grounded; and its value one fixed step earlier, for interpolation. Footsteps and head-bob.
   */
  stepPhase: number;
  prevStepPhase: number;
  /** Lean input: −1 left, 0, +1 right (Q/E), written by the intent system. */
  leanInput: number;
  readonly stamina: Stamina;
  /** Current noise radius (movement or exhausted breathing, with the surface), for HUD and AI. */
  noiseRadiusM: number;
  /** Set on the step the player lands: the fall speed at impact (m/s, positive). Else 0. */
  landedSpeedMps: number;
  /** True on the step a jump starts. */
  jumped: boolean;
  /** Held still because no collider exists under the feet yet (streaming terrain). */
  held: boolean;
};

const DEG = Math.PI / 180;

export function createPlayerSim(tuning: PlayerTuning): PlayerSim {
  return {
    feet: new Vector3(),
    prevFeet: new Vector3(),
    velocity: { x: 0, y: 0 },
    vy: 0,
    yawRad: 0,
    pitchRad: 0,
    move: { x: 0, y: 0 },
    sprintRequested: false,
    sprinting: false,
    sprintLatched: false,
    wantsCrouch: false,
    stance: 'standing',
    grounded: false,
    jump: { coyoteS: 0, bufferS: 0 },
    groundCollider: null,
    surface: DEFAULT_SURFACE,
    groundSpeedMps: 0,
    stepPhase: 0,
    prevStepPhase: 0,
    leanInput: 0,
    stamina: createStamina(tuning.stamina),
    noiseRadiusM: 0,
    landedSpeedMps: 0,
    jumped: false,
    held: false,
  };
}

/**
 * Puts the player at a position, at rest, facing `yawDeg` (and level, unless `pitchDeg`), raised by
 * `liftM`: pass the controller's skin for surface positions, or Rapier spends seconds pushing the
 * capsule out to it.
 */
export function placePlayer(
  sim: PlayerSim,
  position: readonly [number, number, number],
  yawDeg: number,
  pitchDeg = 0,
  liftM = 0,
): void {
  sim.feet.set(position[0], position[1] + liftM, position[2]);
  sim.prevFeet.copy(sim.feet);
  sim.velocity.x = 0;
  sim.velocity.y = 0;
  sim.vy = 0;
  sim.yawRad = yawDeg * DEG;
  sim.pitchRad = pitchDeg * DEG;
  sim.grounded = false;
  sim.jump.coyoteS = 0;
  sim.jump.bufferS = 0;
}

export function spawnPlayer(sim: PlayerSim, level: LevelDef, liftM: number): void {
  placePlayer(sim, level.spawn.position, level.spawn.yawDeg, 0, liftM);
}

const round = (value: number, places = 3): number => {
  const k = 10 ** places;
  return Math.round(value * k) / k;
};

export type PlayerSnapshot = {
  readonly feet: readonly [number, number, number];
  readonly speedMps: number;
  readonly vy: number;
  readonly grounded: boolean;
  readonly stance: Stance;
  readonly wantsCrouch: boolean;
  readonly sprinting: boolean;
  readonly stamina: number;
  readonly exhausted: boolean;
  readonly surface: SurfaceId;
  readonly noiseRadiusM: number;
  readonly yawDeg: number;
  readonly pitchDeg: number;
  readonly held: boolean;
};

/** `__DS__.state().player`: a rounded, plain snapshot (debug; allocates). */
export function playerSnapshot(sim: PlayerSim): PlayerSnapshot {
  return {
    feet: [round(sim.feet.x), round(sim.feet.y), round(sim.feet.z)],
    speedMps: round(Math.hypot(sim.velocity.x, sim.velocity.y)),
    vy: round(sim.vy),
    grounded: sim.grounded,
    stance: sim.stance,
    wantsCrouch: sim.wantsCrouch,
    sprinting: sim.sprinting,
    stamina: round(sim.stamina.value, 1),
    exhausted: sim.stamina.exhausted,
    surface: sim.surface,
    noiseRadiusM: round(sim.noiseRadiusM, 2),
    yawDeg: round(sim.yawRad / DEG, 1),
    pitchDeg: round(sim.pitchRad / DEG, 1),
    held: sim.held,
  };
}
