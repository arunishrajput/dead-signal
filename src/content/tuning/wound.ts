/**
 * A wound (P14.2b, GDD §7.7): a Pishach's first hit. For `durationS` the player limps (speeds ×
 * `limpScale`), stamina comes back slower (× `regenScale`) and the screen's edges close in (the
 * fear look × `screen`); a second hit while wounded kills.
 */
export const WOUND_TUNING = {
  durationS: 60,
  limpScale: 0.7,
  regenScale: 0.5,
  screen: 0.6,
} as const;
export type WoundTuning = typeof WOUND_TUNING;
