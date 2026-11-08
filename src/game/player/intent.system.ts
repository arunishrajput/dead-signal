import type { PlayerTuning } from '@content/tuning/player';
import type { System } from '@engine/core/scheduler';
import type { GameInput } from '@game/input/game-input';
import type { SettingsStore } from '@game/stores/settings.store';
import type { Hands } from './hands';
import { moveVector } from './movement';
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
};

const wrap = (rad: number): number => Math.atan2(Math.sin(rad), Math.cos(rad));
const key = (on: boolean): number => (on ? 1 : 0);

/**
 * Turns input into the player's intent once per frame (`preUpdate`): view angles, the move
 * vector, sprint and crouch (hold or toggle, GDD §11) and the jump buffer. Look applies per frame,
 * not per fixed step, so the view answers the mouse at once. Presses are latched here because the
 * fixed phase may run zero steps in a frame.
 */
export function createIntentSystem({ input, sim, settings, tuning, hands }: IntentDeps): System {
  return {
    id: 'player.intent',
    phase: 'preUpdate',
    enabled: true,
    update: () => {
      const { controls } = settings.getState();

      sim.yawRad = wrap(sim.yawRad - input.look.x);
      const maxPitch = tuning.look.maxPitchDeg * DEG;
      sim.pitchRad = Math.min(maxPitch, Math.max(-maxPitch, sim.pitchRad + input.look.y));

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
