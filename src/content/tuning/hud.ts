/** HUD data flow (ARCHITECTURE §7): the UI reads throttled snapshots, never the hot sim. */
export const HUD_TUNING = {
  /** The player-stats store is published at most this often (with change detection). */
  publishHz: 10,
} as const;
