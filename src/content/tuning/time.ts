/** Hours and minutes → minutes after midnight. */
const hm = (h: number, m = 0): number => h * 60 + m;

/**
 * The game clock (GDD §4, §6.3). Times of day are minutes after midnight. Day 0's night is the
 * Prologue's; nights 1–5 are the chapters'. Daytime is skipped narratively.
 */
export const TIME_TUNING = {
  /** Game seconds per real second: 1 game hour = 2 real minutes. */
  timeScale: 30,
  /** Night begins (Dusk: arrival, safer exploration); the night counter advances here. */
  duskMin: hm(18, 30),
  /** Night ends. */
  dawnMin: hm(5, 30),
  /** The wristwatch stops here every night until the broadcast trigger releases it. */
  broadcastHoldMin: hm(23, 55),
  /** A new game's clock (`?time=` replaces the time of day): Night 1's dusk. */
  start: { day: 1, minuteOfDay: hm(18, 30) },
  /** Time scales offered in the debug panel. */
  debugScales: [0, 1, 30, 120, 600, 3600],
} as const;
