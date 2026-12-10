import type { FlashlightTuning } from '@content/tuning/flashlight';
import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { GameEventBus } from '@game/events';
import type { GameInput } from '@game/input/game-input';
import type { SettingsStore } from '@game/stores/settings.store';
import type { PerspectiveCamera, SpotLight } from 'three/webgpu';
import { Vector3 } from 'three/webgpu';
import type { Spring } from './camera';
import { smoothToward, stepSpring } from './camera';
import type { Flashlight } from './flashlight';
import {
  adaptationScale,
  beamLevel,
  meteredLux,
  pressFlashlight,
  tickFlashlight,
} from './flashlight';
import type { PlayerSim } from './player-sim';

type FlashlightDeps = {
  readonly sim: PlayerSim;
  readonly flashlight: Flashlight;
  readonly light: SpotLight;
  readonly camera: PerspectiveCamera;
  readonly input: GameInput;
  readonly settings: SettingsStore;
  readonly events: GameEventBus;
  readonly tuning: FlashlightTuning;
  readonly player: PlayerTuning;
  /**
   * The distance to the first solid thing along a ray from (ox, oy, oz) in the unit direction
   * (dx, dy, dz), or null within `maxM` (the torch's metering, P18.7). Absent: no adaptation.
   */
  readonly probe?: (
    ox: number,
    oy: number,
    oz: number,
    dx: number,
    dy: number,
    dz: number,
    maxM: number,
  ) => number | null;
};

/**
 * This frame's beam, for `__DS__`: how focused (0 to 1, eased), the metered illuminance (lux) and
 * the eye's adaptation (the intensity's scale, 1 unadapted).
 */
export type FlashlightView = { focus: number; lux: number; adapt: number };

const DEG = Math.PI / 180;
const TAU = Math.PI * 2;
/** How far ahead of the torch its target sits (only the direction matters). */
const AIM_M = 10;

const wrap = (rad: number): number => Math.atan2(Math.sin(rad), Math.cos(rad));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * The torch (`update` phase, after the camera rig): the button toggles (or shakes a low cell),
 * RMB focuses, the cell drains, and the beam's brightness, cone and range follow. The light sits
 * in the right hand below the eye and aims where the view looks, lagging behind turns on a
 * critically damped spring and swaying with the steps and a slow idle drift (GDD §7.2).
 */
export function createFlashlightSystem(deps: FlashlightDeps): System & {
  readonly view: FlashlightView;
} {
  const { sim, flashlight: f, light, camera, input, settings, events, tuning, player } = deps;
  const view: FlashlightView = { focus: 0, lux: 0, adapt: 1 };
  const rays = 1 + tuning.adapt.ringRays;
  const distances = new Array<number>(rays).fill(0);
  const weights = new Array<number>(rays).fill(
    (1 - tuning.adapt.centreWeight) / tuning.adapt.ringRays,
  );
  weights[0] = tuning.adapt.centreWeight;
  const across = new Vector3();
  const upward = new Vector3();
  const dir = new Vector3();
  let wasLit = false;
  const lagYaw: Spring = { x: 0, v: 0 };
  const lagPitch: Spring = { x: 0, v: 0 };
  const hand = new Vector3();
  const aim = new Vector3();
  let lastYaw = sim.yawRad;
  let lastPitch = sim.pitchRad;

  return {
    id: 'player.flashlight',
    phase: 'update',
    // After player.camera (order 0), which places the eye this frame.
    order: 10,
    enabled: true,
    view,
    update: (ctx, dtS) => {
      if (input.pressed('flashlight')) {
        const result = pressFlashlight(f, ctx.elapsedS, tuning);
        if (result === 'shaken') events.emit('flashlight:shaken', { boostS: tuning.shake.boostS });
        else if (result === 'toggled') events.emit('flashlight:toggled', { on: f.on });
      }
      f.focused = f.on && input.held('focusBeam');
      if (tickFlashlight(f, dtS, tuning)) events.emit('flashlight:toggled', { on: false });

      const gentle = settings.getState().accessibility.photosensitivity;
      f.level = beamLevel(f, ctx.elapsedS, tuning, gentle);
      view.focus = smoothToward(view.focus, f.focused ? 1 : 0, tuning.focus.blendS, dtS);
      // The light's cone holds the beam and its spill (the cookie shapes both).
      const coneDeg = lerp(tuning.coneDeg, tuning.focus.coneDeg, view.focus) * tuning.spillScale;
      light.angle = (coneDeg / 2) * DEG;
      light.distance = lerp(tuning.rangeM, tuning.focus.rangeM, view.focus);
      light.penumbra = tuning.penumbra;
      // Kept on with zero intensity rather than hidden: a change in the scene's light set
      // recompiles every lit material.
      light.intensity =
        tuning.intensityCd * lerp(1, tuning.focus.intensityScale, view.focus) * f.level;

      // Lag: the beam's offset from the view grows by how far the view turned this frame and
      // springs back to zero.
      lagYaw.x -= wrap(sim.yawRad - lastYaw);
      lagPitch.x -= sim.pitchRad - lastPitch;
      lastYaw = sim.yawRad;
      lastPitch = sim.pitchRad;
      stepSpring(lagYaw, tuning.rig.lagRadPerS, dtS);
      stepSpring(lagPitch, tuning.rig.lagRadPerS, dtS);

      const phase = sim.prevStepPhase + (sim.stepPhase - sim.prevStepPhase) * ctx.alpha;
      const walk = Math.min(1.5, sim.groundSpeedMps / player.move.walkMps);
      const sway = tuning.rig.swayDeg * DEG * walk;
      const idle = tuning.rig.idleDriftDeg * DEG;
      const idleT = (TAU * ctx.elapsedS) / tuning.rig.idlePeriodS;
      const yaw = sim.yawRad + lagYaw.x + sway * Math.sin(Math.PI * phase) + idle * Math.sin(idleT);
      const pitch =
        sim.pitchRad +
        lagPitch.x +
        sway * 0.5 * Math.cos(TAU * phase) +
        idle * 0.6 * Math.sin(idleT * 1.7);

      const [right, up, forward] = tuning.rig.handOffsetM;
      hand.set(right, up, -forward).applyQuaternion(camera.quaternion).add(camera.position);
      aim.set(-Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw) * Math.cos(pitch));
      light.position.copy(hand);
      light.target.position.copy(hand).addScaledVector(aim, AIM_M);

      // The eye adapts to what the beam lights (P18.7): metered at full charge, so a low cell's
      // flicker isn't fought, and set at once when the torch comes on.
      const lit = f.level > 0 && deps.probe !== undefined;
      if (lit && deps.probe) {
        const { adapt } = tuning;
        const halfRad = (lerp(tuning.coneDeg, tuning.focus.coneDeg, view.focus) / 2) * DEG;
        const ring = adapt.ringShare * halfRad;
        across.set(-aim.z, 0, aim.x);
        if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
        across.normalize();
        upward.crossVectors(across, aim);
        for (let i = 0; i < rays; i++) {
          if (i === 0) dir.copy(aim);
          else {
            const phi = (TAU * (i - 1)) / adapt.ringRays;
            dir
              .copy(aim)
              .multiplyScalar(Math.cos(ring))
              .addScaledVector(across, Math.sin(ring) * Math.cos(phi))
              .addScaledVector(upward, Math.sin(ring) * Math.sin(phi));
          }
          const hit = deps.probe(hand.x, hand.y, hand.z, dir.x, dir.y, dir.z, light.distance);
          distances[i] = hit ?? light.distance;
        }
        view.lux = meteredLux(
          tuning.intensityCd * lerp(1, tuning.focus.intensityScale, view.focus),
          distances,
          weights,
          adapt.minDistM,
        );
        const target = adaptationScale(view.lux, adapt);
        view.adapt = !wasLit
          ? target
          : smoothToward(
              view.adapt,
              target,
              target < view.adapt ? adapt.brighterS : adapt.darkerS,
              dtS,
            );
        light.intensity *= view.adapt;
      }
      wasLit = lit;
    },
  };
}
