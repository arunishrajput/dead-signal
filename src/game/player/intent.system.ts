import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { GameInput } from '@game/input/game-input';
import type { SettingsStore } from '@game/stores/settings.store';
import type { Hands } from './hands';
import { moveVector } from './movement';
import type { PlayerFx } from './player-fx';
import type { PlayerSim } from './player-sim';

const DEG = Math.PI / 180;
/** Move input below this counts as standing still (it releases a toggled sprint). */
const STILL = 0.1;

type IntentDeps = {
  readonly input: GameInput;
  readonly sim: PlayerSim;
  readonly settings: SettingsStore;
  readonly tuning: PlayerTuning;
  /** A raised radio takes Q/E for tuning (P11.7): no leaning then. */
  readonly hands?: Hands;
  /** Panic (P14.1): coarse look and a jerk toward a sound. */
  readonly fx?: PlayerFx;
};

const wrap = (rad: number): number => Math.atan2(Math.sin(rad), Math.cos(rad));
const key = (on: boolean): number => (on ? 1 : 0);

/**
 * Turns input into the player's intent once per frame (`preUpdate`): view angles, the move
 * vector, sprint and crouch (hold or toggle, GDD §11) and the jump buffer. Look applies per frame,
 * not per fixed step, so the view answers the mouse at once. Presses are latched here because the
 * fixed phase may run zero steps in a frame.
 */
export function createIntentSystem({
  input,
  sim,
  settings,
  tuning,
  hands,
  fx,
}: IntentDeps): System {
  // Child mode (P17.3) was on last frame: when it ends, he stands.
  let wasChild = false;
  return {
    id: 'player.intent',
    phase: 'preUpdate',
    enabled: true,
    update: (_ctx, dt) => {
      const { controls } = settings.getState();

      // Panic (GDD §7.8): the hand on the mouse loses its fine control, and the head snaps
      // toward the last sound.
      const look = (fx && fx.panicS > 0 ? fx.lookScale : 1) * (fx?.storySlow ?? 1);
      let jerk = 0;
      if (fx && fx.jerkYawRad !== 0) {
        const share = Math.min(1, dt / Math.max(1e-3, fx.jerkS));
        jerk = Math.abs(fx.jerkYawRad) < 1e-3 ? fx.jerkYawRad : fx.jerkYawRad * share;
        fx.jerkYawRad -= jerk;
      }
      let nudge = 0;
      if (fx && fx.nudgePitchRad !== 0) {
        const share = Math.min(1, dt / Math.max(1e-3, fx.jerkS));
        nudge = Math.abs(fx.nudgePitchRad) < 1e-3 ? fx.nudgePitchRad : fx.nudgePitchRad * share;
        fx.nudgePitchRad -= nudge;
      }
      sim.yawRad = wrap(sim.yawRad - input.look.x * look + jerk);
      const maxPitch = tuning.look.maxPitchDeg * DEG;
      sim.pitchRad = Math.min(
        maxPitch,
        Math.max(-maxPitch, sim.pitchRad + input.look.y * look + nudge),
      );

      moveVector(
        key(input.held('moveRight')),
        key(input.held('moveLeft')),
        key(input.held('moveForward')),
        key(input.held('moveBack')),
        input.leftStick,
        sim.move,
      );
      const moving = Math.hypot(sim.move.x, sim.move.y) > STILL;

      if (controls.toggleSprint) {
        if (input.pressed('sprint')) sim.sprintLatched = !sim.sprintLatched;
        if (!moving) sim.sprintLatched = false;
        sim.sprintRequested = sim.sprintLatched;
      } else {
        sim.sprintRequested = input.held('sprint');
      }

      if (controls.toggleCrouch) {
        if (input.pressed('crouch')) sim.wantsCrouch = !sim.wantsCrouch;
        // Sprinting or jumping out of a toggled crouch stands up first.
        if (sim.wantsCrouch && (input.pressed('sprint') || input.pressed('jump'))) {
          sim.wantsCrouch = false;
          sim.leanInput = 0;
          return;
        }
      } else {
        sim.wantsCrouch = input.held('crouch');
      }

      // A child (P17.3): low, never running or jumping (the crouch's eye height and pace); grown
      // again, he stands (a toggled crouch would otherwise stay).
      if (fx?.child) {
        sim.wantsCrouch = true;
        sim.sprintRequested = false;
        sim.sprintLatched = false;
        wasChild = true;
      } else if (wasChild) {
        wasChild = false;
        sim.wantsCrouch = false;
      }

      if (input.pressed('jump') && !sim.wantsCrouch && sim.stance === 'standing') {
        sim.jump.bufferS = tuning.jump.bufferS;
      }

      // No leaning mid-sprint, nor while Q/E tune a raised radio.
      sim.leanInput =
        sim.sprinting || hands?.radioRaised
          ? 0
          : key(input.held('leanRight')) - key(input.held('leanLeft'));
    },
  };
}
