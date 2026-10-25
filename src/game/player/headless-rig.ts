// Test support only (imported by *.rapier.test.ts, never by the app): the player's real systems in
// a headless Rapier world (the same 0.19.2 build @react-three/rapier uses) with the greybox.
import { GREYBOX } from '@content/levels/greybox';
import { CAMERA_TUNING } from '@content/tuning/camera';
import RAPIER from '@dimforge/rapier3d-compat';
import type { System, SystemContext } from '@engine/core/scheduler';
import { createScheduler } from '@engine/core/scheduler';
import type { PhysicsWorld } from '@engine/physics/rapier';
import type { GameEventBus } from '@game/events';
import { createGameEvents } from '@game/events';
import { buildLevelColliders } from '@game/level/colliders';
import type { SettingsStore } from '@game/stores/settings.store';
import { createSettingsStore } from '@game/stores/settings.store';
import type { GroundGate } from '@game/world/ground-gate';
import type { SurfaceMap } from '@game/world/surface-map';
import { createSurfaceMap } from '@game/world/surface-map';
import { PerspectiveCamera } from 'three/webgpu';
import { createPlayerBody } from './body';
import type { CameraRigState } from './camera-rig.system';
import { createCameraRigSystem } from './camera-rig.system';
import { createControllerSystem } from './controller.system';
import type { LiveTuning } from './debug';
import { createLiveTuning } from './debug';
import type { PlayerSim } from './player-sim';
import { createPlayerSim, placePlayer } from './player-sim';

export const FIXED_DT = 1 / 60;

export type Intent = {
  readonly forward?: number;
  readonly right?: number;
  readonly sprint?: boolean;
  readonly crouch?: boolean;
  readonly lean?: number;
  /** Fixed step (or frame) index at which to press jump. */
  readonly jumpAt?: number;
};

export type HeadlessRig = {
  readonly sim: PlayerSim;
  readonly events: GameEventBus;
  readonly world: PhysicsWorld;
  readonly tuning: LiveTuning;
  readonly settings: SettingsStore;
  readonly camera: PerspectiveCamera;
  readonly cameraState: CameraRigState;
  /** Moves the player instantly, like `__DS__.teleport` (feet position). */
  teleport(at: readonly [number, number, number], yawDeg?: number): void;
  /** Runs `seconds` of bare fixed steps (controller + physics); `each` after every step. */
  run(seconds: number, intent: Intent, each?: (sim: PlayerSim, step: number) => void): void;
  /**
   * Runs `seconds` of whole frames at `hz` through a real scheduler (controller and physics in
   * the fixed phase, the camera rig in update); `each` after every frame.
   */
  frames(hz: number, seconds: number, intent: Intent, each?: (frame: number) => void): void;
};

const CTX: SystemContext = {
  frame: 0,
  elapsedS: 0,
  frameDtS: FIXED_DT,
  alpha: 0,
  substeps: 1,
  paused: false,
};

export async function initRapier(): Promise<void> {
  await RAPIER.init();
}

export type HeadlessRigOptions = {
  /** Build the greybox's colliders (default true); false for a world of `extra` colliders only. */
  readonly greybox?: boolean;
  /** The controller's ground gate (streamed terrain); default: always solid. */
  readonly ground?: GroundGate;
  /** The surface map colliders register with (default: a new one). */
  readonly surfaces?: SurfaceMap;
};

/** A rig at a greybox marker or position; `extra` adds colliders (e.g. a test obstacle). */
export function createHeadlessRig(
  at: string | readonly [number, number, number],
  yawDeg = 0,
  extra?: (world: PhysicsWorld, rapier: typeof RAPIER) => void,
  options: HeadlessRigOptions = {},
): HeadlessRig {
  const world = new RAPIER.World({ x: 0, y: -9.81, z: 0 });
  const surfaces = options.surfaces ?? createSurfaceMap();
  if (options.greybox ?? true) buildLevelColliders(world, RAPIER, GREYBOX, surfaces);
  extra?.(world, RAPIER);
  const tuning = createLiveTuning();
  const sim = createPlayerSim(tuning);
  const position = typeof at === 'string' ? GREYBOX.markers[at] : at;
  if (!position) throw new Error(`no marker ${String(at)}`);
  placePlayer(sim, position, yawDeg, 0, tuning.body.skinM);
  const body = createPlayerBody(world, RAPIER, tuning, sim.feet);
  const events = createGameEvents();
  const settings = createSettingsStore(null);
  const camera = new PerspectiveCamera(settings.getState().fovDeg, 16 / 9, 0.05, 500);
  const controller = createControllerSystem({
    sim,
    body,
    tuning,
    rapier: RAPIER,
    surfaces,
    events,
    ...(options.ground ? { ground: options.ground } : {}),
  });
  const rig = createCameraRigSystem({
    sim,
    camera,
    tuning,
    cam: CAMERA_TUNING,
    settings,
    body,
    events,
  });
  const physics: System = {
    id: 'physics.step',
    phase: 'fixed',
    enabled: true,
    update: (_, dtS) => {
      world.timestep = dtS;
      world.step();
    },
  };

  const apply = (intent: Intent, index: number): void => {
    sim.move.x = intent.right ?? 0;
    sim.move.y = intent.forward ?? 0;
    sim.sprintRequested = intent.sprint ?? false;
    sim.wantsCrouch = intent.crouch ?? false;
    sim.leanInput = intent.lean ?? 0;
    if (intent.jumpAt === index) sim.jump.bufferS = tuning.jump.bufferS;
  };

  world.step();
  // Settle onto the ground first.
  for (let i = 0; i < 20; i++) {
    controller.update(CTX, FIXED_DT);
    world.step();
  }

  let scheduler: ReturnType<typeof createScheduler> | null = null;
  return {
    sim,
    events,
    world,
    tuning,
    settings,
    camera,
    cameraState: rig.state,
    teleport: (at, yawDeg) => {
      placePlayer(sim, at, yawDeg ?? (sim.yawRad * 180) / Math.PI, 0, tuning.body.skinM);
      body.teleport(sim.feet);
    },
    run: (seconds, intent, each) => {
      const steps = Math.round(seconds / FIXED_DT);
      for (let i = 0; i < steps; i++) {
        apply(intent, i);
        controller.update(CTX, FIXED_DT);
        world.step();
        each?.(sim, i);
      }
    },
    frames: (hz, seconds, intent, each) => {
      if (!scheduler) {
        scheduler = createScheduler();
        scheduler.register(controller);
        scheduler.register(physics);
        scheduler.register(rig);
      }
      const count = Math.round(seconds * hz);
      for (let i = 0; i < count; i++) {
        apply(intent, i);
        scheduler.frame(1 / hz);
        each?.(i);
      }
    },
  };
}
