/**
 * Kalaghat's sky calendar (GDD §2, §6.3): where and when the sun and moon stand. Monsoon 1997 in
 * the Kumaon hills, so long summer days: real sunset is ~19:00 by the watch, but the bowl's rim
 * hides the sun earlier (`TIME_TUNING.duskMin` 18:30 is the valley's dusk).
 */
export const CALENDAR = {
  /** Kumaon, about Almora's latitude. */
  latitudeDeg: 29.6,
  /** Game day 0 (the Prologue's night) is 1 August 1997, in Shravan. */
  dayOfYear0: 213,
  /** Local solar noon by the watch (IST is set for 82.5°E; Kalaghat is near 79.6°E). */
  solarNoonMin: 12 * 60 + 18,
  /**
   * Moon phase per night (index = night, 0 = the Prologue's; 0 new, 0.5 full). The story outranks
   * the almanac: a waxing moon through Night 3's gibbous one (clear moonlit nights are rare and
   * precious), then Night 4 is the new moon, Shravan Amavasya, pitch black. Between nights, the
   * phase moves on during the (skipped) daytime, so the moon never jumps in view.
   */
  moonPhases: [0.26, 0.3, 0.35, 0.4, 0, 0.03],
} as const;
