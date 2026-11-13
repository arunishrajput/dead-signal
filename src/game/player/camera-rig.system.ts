import type { CameraTuning } from '@content/tuning/camera';
import { HIDING_TUNING } from '@content/tuning/hiding';
import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { GameEventBus } from '@game/events';
import type { SettingsStore } from '@game/stores/settings.store';
import type { PerspectiveCamera } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';
import type { PlayerBody } from './body';
import type { BobAmplitude, BobOffset, LeanPose, Spring } from './camera';
import { bobAmplitude, bobOffset, kickLanding, leanPose, smoothToward, stepSpring } from './camera';
import type { HiddenView } from './hiding';
import { eyeHeightFor } from './movement';
import type { PlayerFx } from './player-fx';
import type { PlayerSim } from './player-sim';

type CameraRigDeps = {
  readonly sim: PlayerSim;
  readonly camera: PerspectiveCamera;
  readonly tuning: PlayerTuning;
  readonly cam: CameraTuning;
  readonly settings: SettingsStore;
  readonly body: PlayerBody;
  readonly events: GameEventBus;
  /** Fear's sway (P14.1). */
  readonly fx?: PlayerFx;
  /** Hidden (P14.7): the eye is the hide spot's, peeking shifts it aside. */
  readonly hidden?: HiddenView;
};

/** Fear's sway (GDD §7.8): three slow, incommensurate swings on yaw, pitch and roll, s. */
const SWAY_PERIODS_S = [3.7, 5.3, 4.1] as const;
const TAU = Math.PI * 2;
/** Peeking round cover tilts the head this much at full lean, radians. */
const PEEK_ROLL_RAD = 0.1;

/** What the rig did this frame, for `__DS__.state().camera` and tests. */
export type CameraRigState = {
  eyeM: number;
  bobY: number;
  dipM: number;
  lean: number;
  fovDeg: number;
};

/**
 * The first-person camera rig (`update` phase, GDD §7.1). The eye follows the feet interpolated
 * between the last two fixed steps with the scheduler's alpha (smooth at any frame rate), at an
 * eye height that blends between stances. On top: head-bob tied to the footsteps (off with Reduce
 * Motion), a landing dip on a critically damped spring, lean (Q/E, ±12°, swept so the head stops
 * at walls) and a sprint FOV kick over the FOV setting.
 */
export function createCameraRigSystem(
  deps: CameraRigDeps,
): System & { readonly state: CameraRigState } {
  const { sim, camera, tuning, cam, settings, body, events, fx, hidden } = deps;
  const eye = new Vector3();
  const head = new Vector3();
  const amplitude: BobAmplitude = { vertical: 0, lateral: 0, rollRad: 0 };
  const bob: BobOffset = { y: 0, x: 0, rollRad: 0 };
  const lean: LeanPose = { x: 0, y: 0, rollRad: 0 };
  const dip: Spring = { x: 0, v: 0 };
  const state: CameraRigState = { eyeM: 0, bobY: 0, dipM: 0, lean: 0, fovDeg: camera.fov };
  let eyeM = eyeHeightFor(sim.stance, tuning.body);
  let bobWeight = 0;
  let leanAmount = 0;
  let sprintWeight = 0;
  let unsubscribe = (): void => {};
  let unsubscribeFov = (): void => {};
  const applyFov = (fovDeg: number): void => {
    const reduce = settings.getState().accessibility.reduceMotion;
    const kick = cam.sprintFov.kickDeg * (reduce ? cam.reduceMotion.fovKickScale : 1);
    const fov = fovDeg + kick * sprintWeight;
    if (Math.abs(camera.fov - fov) > 1e-3) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    state.fovDeg = camera.fov;
  };

  return {
    id: 'player.camera',
    phase: 'update',
    enabled: true,
    state,
    init: () => {
      // Yaw first, then pitch, then roll: the usual first-person order.
      camera.rotation.order = 'YXZ';
      // The FOV setting shows at once, also behind the settings menu over a paused game (the
      // update phase doesn't run then).
      unsubscribeFov = settings.subscribe((s, prev) => {
        if (s.fovDeg !== prev.fovDeg) applyFov(s.fovDeg);
      });
      unsubscribe = events.on('player:landed', (landing) => {
        const reduce = settings.getState().accessibility.reduceMotion;
        kickLanding(
          dip,
          landing.fallSpeedMps,
          cam.landing,
          reduce ? cam.reduceMotion.landingScale : 1,
        );
      });
    },
    update: (ctx, dtS) => {
      const { accessibility, fovDeg } = settings.getState();
      const reduce = accessibility.reduceMotion;

      if (fx?.deathActive) {
        // A death sequence (P14.8): its pose over the eye, falling.
        const dp = fx.deathPose;
        eye.lerpVectors(sim.prevFeet, sim.feet, ctx.alpha);
        const eyeY = hidden?.active ? hidden.eyeY : eye.y + eyeM;
        const ex = hidden?.active ? hidden.eyeX : eye.x;
        const ez = hidden?.active ? hidden.eyeZ : eye.z;
        camera.position.set(ex, Math.max(eye.y + 0.25, eyeY - dp.dropM), ez);
        camera.rotation.set(dp.pitchRad, dp.yawRad, dp.rollRad);
        applyFov(fovDeg);
        return;
      }
      if (hidden?.active) {
        // Inside, under or behind the spot: its eye, shifted aside and tilted a little to peek.
        const rx = Math.cos(hidden.yawRad);
        const rz = -Math.sin(hidden.yawRad);
        const shift = hidden.peek * HIDING_TUNING.peek.shiftM;
        camera.position.set(hidden.eyeX + rx * shift, hidden.eyeY, hidden.eyeZ + rz * shift);
        camera.rotation.set(sim.pitchRad, sim.yawRad, -hidden.peek * PEEK_ROLL_RAD);
        applyFov(fovDeg);
        state.eyeM = hidden.eyeY - sim.feet.y;
        return;
      }
      eye.lerpVectors(sim.prevFeet, sim.feet, ctx.alpha);
      eyeM = smoothToward(eyeM, eyeHeightFor(sim.stance, tuning.body), cam.crouchBlendS, dtS);

      const phase = sim.prevStepPhase + (sim.stepPhase - sim.prevStepPhase) * ctx.alpha;
      bobAmplitude(sim.groundSpeedMps, sim.stance, tuning.move, cam.bob, amplitude);
      bobWeight = smoothToward(bobWeight, sim.grounded && !reduce ? 1 : 0, cam.bob.fadeS, dtS);
      bobOffset(phase, amplitude, bobWeight, bob);

      stepSpring(dip, cam.landing.springRadPerS, dtS);

      // Lean: sweep the head toward the lean side and only go as far as it's free.
      const rightX = Math.cos(sim.yawRad);
      const rightZ = -Math.sin(sim.yawRad);
      let leanTarget = 0;
      if (sim.leanInput !== 0) {
        const full = leanPose(sim.leanInput, eyeM, cam.lean, lean);
        const reach = Math.abs(full.x);
        head.set(eye.x, eye.y + eyeM, eye.z);
        const sign = Math.sign(sim.leanInput);
        const free = body.headClearance(
          head,
          rightX * sign,
          rightZ * sign,
          reach,
          cam.lean.headRadiusM,
        );
        leanTarget = reach > 0 ? sim.leanInput * Math.min(1, free / reach) : 0;
      }
      leanAmount = smoothToward(leanAmount, leanTarget, cam.lean.blendS, dtS);
      leanPose(leanAmount, eyeM, cam.lean, lean);

      const side = bob.x + lean.x;
      camera.position.set(
        eye.x + rightX * side,
        eye.y + eyeM + bob.y + dip.x + lean.y,
        eye.z + rightZ * side,
      );
      // Fear's sway (P14.1): a slight drift of the head, none under Reduce Motion.
      const sway = fx && !reduce ? fx.swayRad : 0;
      const t = ctx.elapsedS;
      const [py, pp, pr] = SWAY_PERIODS_S;
      camera.rotation.set(
        sim.pitchRad + sway * 0.6 * Math.sin((TAU * t) / pp + 1),
        sim.yawRad + sway * Math.sin((TAU * t) / py),
        bob.rollRad + lean.rollRad + sway * 0.5 * Math.sin((TAU * t) / pr + 2),
      );

      const sprintingFast = sim.sprinting && sim.groundSpeedMps > tuning.move.walkMps;
      sprintWeight = smoothToward(sprintWeight, sprintingFast ? 1 : 0, cam.sprintFov.blendS, dtS);
      applyFov(fovDeg);

      state.eyeM = eyeM;
      state.bobY = bob.y;
      state.dipM = dip.x;
      state.lean = leanAmount;
    },
    dispose: () => {
      unsubscribe();
      unsubscribeFov();
    },
  };
}
