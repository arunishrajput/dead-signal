import type { PlayerTuning } from '@content/tuning/player';
import { PLAYER_TUNING } from '@content/tuning/player';
import type { DebugControl, DebugFolder } from '@engine/debug/panel';
import type { PlayerSim } from './player-sim';

type Mutable<T> = { -readonly [K in keyof T]: T[K] extends object ? Mutable<T[K]> : T[K] };

/** A per-session copy of the player tuning that the debug panel may change live. */
export type LiveTuning = Mutable<PlayerTuning>;

export function createLiveTuning(): LiveTuning {
  return {
    move: { ...PLAYER_TUNING.move },
    jump: { ...PLAYER_TUNING.jump },
    strideM: { ...PLAYER_TUNING.strideM },
    gravityMps2: PLAYER_TUNING.gravityMps2,
    maxFallMps: PLAYER_TUNING.maxFallMps,
    look: { ...PLAYER_TUNING.look },
    stamina: { ...PLAYER_TUNING.stamina },
    body: { ...PLAYER_TUNING.body },
  };
}

/** A number control bound to `target[key]`. */
function field<K extends string>(
  target: Record<K, number>,
  key: K,
  min: number,
  max: number,
  step: number,
): DebugControl {
  return {
    kind: 'number',
    min,
    max,
    step,
    get: () => target[key],
    set: (value) => {
      target[key] = value;
    },
  };
}

/**
 * The Player panel folder: movement feel, live (GDD §7.1 values are the defaults). Body sizes and
 * slope limits are built into the Rapier controller, so they stay out of here.
 */
export function playerDebugFolder(tuning: LiveTuning): DebugFolder {
  const { move, jump } = tuning;
  return {
    walkMps: field(move, 'walkMps', 0.5, 4, 0.1),
    sprintMps: field(move, 'sprintMps', 2, 9, 0.1),
    crouchMps: field(move, 'crouchMps', 0.3, 2, 0.05),
    accelMps2: field(move, 'accelMps2', 2, 30, 0.5),
    decelMps2: field(move, 'decelMps2', 2, 40, 0.5),
    airControl: field(move, 'airControl', 0, 1, 0.05),
    jumpApexM: field(jump, 'apexM', 0.2, 2, 0.05),
  };
}

/** The player's line in the `?debug` overlay. */
export function playerOverlayLine(sim: PlayerSim): string {
  const s = sim.stamina;
  return [
    `player  ${sim.stance}${sim.grounded ? '' : ' (air)'}`,
    `speed ${sim.groundSpeedMps.toFixed(2)} m/s${sim.sprinting ? ' sprint' : ''}`,
    `stamina ${s.value.toFixed(0).padStart(3)}${s.exhausted ? ' EXHAUSTED' : ''}`,
    `noise ${sim.noiseRadiusM.toFixed(1)} m on ${sim.surface}`,
  ].join('  │  ');
}
