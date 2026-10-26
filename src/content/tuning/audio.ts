/** The audio mix (ARCHITECTURE §16, GDD §12): buses, the master chain, the voice budget. */

/** The mix buses under the master. Every bus but `ui` has a volume setting (`settings.volume`). */
export const AUDIO_BUSES = ['music', 'ambience', 'sfx', 'voice', 'ui'] as const;
export type AudioBusId = (typeof AUDIO_BUSES)[number];

export const AUDIO_TUNING = {
  /** Voices playing at once (one-shots; ambience beds and synths are apart). ARCHITECTURE §16. */
  maxVoices: 32,
  /** Pause, menus and a hidden tab fade the output this long before suspending, s. */
  fadeS: 0.08,
  /** A stopped or stolen voice fades out over this, s (short enough to read as a cut). */
  stopFadeS: 0.025,
  /** Volume settings ease with this time constant, s. */
  volumeSmoothingS: 0.02,
  /**
   * Gentle glue on the master: assets sit at −18 to −23 LUFS (ASSETS §4), so only the loud
   * moments (thunder overhead, scares, stingers) reach −12 dBFS and get leaned on.
   */
  compressor: { thresholdDb: -12, kneeDb: 10, ratio: 2, attackS: 0.01, releaseS: 0.3 },
  /** The last stage: holds the sum under full scale (Web Audio's compressor looks ahead ~6 ms). */
  limiter: { thresholdDb: -1, kneeDb: 0, ratio: 20, attackS: 0.002, releaseS: 0.15 },
  /**
   * Voice-pool ranks: when 32 voices play, a new one steals the lowest (then the least audible,
   * then the oldest). Story voice and UI are never stolen by the world.
   */
  priority: {
    ambience: 10,
    footstep: 40,
    sfx: 50,
    creature: 70,
    stinger: 80,
    voice: 90,
    ui: 100,
  },
  /** Debug test tone (`__DS__.audio.tone`, the Audio panel). */
  debugTone: { hz: 440, gain: 0.25 },
} as const;
