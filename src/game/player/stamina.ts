import type { PlayerTuning } from '@content/tuning/player';

type StaminaTuning = PlayerTuning['stamina'];

/** Sprint stamina (GDD §7.1). Mutated in place by {@link tickStamina}. */
export type Stamina = {
  value: number;
  /** Below `exhaustedBelow` until back at `recoverAt`: no sprinting, loud breathing. */
  exhausted: boolean;
  /** Seconds since stamina last drained (regen waits `regenDelayS`). */
  restS: number;
};

export function createStamina(tuning: StaminaTuning): Stamina {
  return { value: tuning.max, exhausted: false, restS: tuning.regenDelayS };
}

/** Sprinting needs stamina left and the player not exhausted. */
export function canSprintWith(stamina: Readonly<Stamina>): boolean {
  return !stamina.exhausted && stamina.value > 0;
}

/** One step: drain while sprinting, else regenerate after the delay; then update exhaustion. */
export function tickStamina(
  stamina: Stamina,
  sprinting: boolean,
  dtS: number,
  tuning: StaminaTuning,
  /** A wound slows it (P14.2b): regeneration × this. */
  regenScale = 1,
): void {
  if (sprinting) {
    stamina.value = Math.max(0, stamina.value - tuning.sprintDrainPerS * dtS);
    stamina.restS = 0;
  } else {
    stamina.restS += dtS;
    if (stamina.restS >= tuning.regenDelayS) {
      stamina.value = Math.min(tuning.max, stamina.value + tuning.regenPerS * regenScale * dtS);
    }
  }
  if (!stamina.exhausted && stamina.value < tuning.exhaustedBelow) stamina.exhausted = true;
  else if (stamina.exhausted && stamina.value >= tuning.recoverAt) stamina.exhausted = false;
}
