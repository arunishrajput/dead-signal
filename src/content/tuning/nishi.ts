/**
 * The Nishi, the Caller (P14.5, GDD §7.9, §8.3; `game/ai/nishi/`): invisible, a voice. It calls
 * the player's name twice from behind or to the side in a loved voice; for a while after each
 * call, turning toward it or walking toward it is fatal. A real third call comes only in authored
 * story moments. When the Director sends one: `DIRECTOR_TUNING.nishi`.
 */
export type NishiVoice = 'sharda' | 'bhola' | 'jaiswal';
export const NISHI_VOICES: readonly NishiVoice[] = ['sharda', 'bhola', 'jaiswal'];

export const NISHI_TUNING = {
  /** The first call: this far off (GDD: 6–12 m), from behind or to the side. */
  firstM: [6, 12] as const,
  /** Later calls come closer, m. */
  laterM: [3, 6] as const,
  /** Off the player's facing (degrees): 90 is straight to the side, 180 straight behind. */
  offDeg: [100, 260] as const,
  /** Each later call comes this long after the one before (GDD: 3–5 s), s. */
  gapS: [3, 5] as const,
  /** After each call, for this long, the rule holds (GDD: 6 s), s. */
  windowS: 6,
  /** Turning the view within this of the call's direction breaks the rule (GDD: ±50°), degrees. */
  lookDeg: 50,
  /** Closing on the call by this much breaks the rule (GDD: 1.5 m), m. */
  approachM: 1.5,
  /** The fear each call gives, BPM (and the taking's). */
  callFear: 22,
  takenFear: 60,
  /** The punishment: the silhouette shows this long (GDD: a single frame), then death after `diesAfterS`. */
  flashS: 0.06,
  diesAfterS: 0.9,
  /** Each voice's two calls (placeholder lines until P15's voices; GDD: later the player's own). */
  lines: {
    sharda: ['line:nishi-sharda-1', 'line:nishi-sharda-2'],
    bhola: ['line:nishi-bhola-1', 'line:nishi-bhola-2'],
    jaiswal: ['line:nishi-jaiswal-1', 'line:nishi-jaiswal-2'],
  } satisfies Record<NishiVoice, readonly [string, string]>,
} as const;
export type NishiTuning = typeof NISHI_TUNING;
