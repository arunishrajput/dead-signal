/** The audio mix (ARCHITECTURE §16, GDD §12): buses, the master chain, the voice budget. */
import type { RadioTuning } from '@engine/audio/radio';
import type { DistanceSettings } from '@engine/audio/spatial-math';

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
  /** Spatial audio (P9.2): the listener on the camera, HRTF emitters, occlusion rays. */
  spatial: {
    /** Panners and the listener ease toward new positions with this time constant, s. */
    positionSmoothingS: 0.02,
    occlusion: {
      openHz: 20_000,
      /** Fully blocked: a wall passes the body of a sound, not its edge. */
      closedHz: 700,
      closedGain: 0.45,
      /** One at the source, two aimed to either side of it: a sound round a corner is partly heard. */
      raysPerEmitter: 3,
      spreadM: 0.6,
      /** Rays a frame across every emitter (round-robin): 3 emitters' worth. */
      raysPerFrame: 9,
      /** Rays stop this short of the source, m (a source on a wall or the ground isn't "behind" it). */
      endClearanceM: 0.3,
      smoothingS: 0.12,
    },
  },
  /** Distance falloff by kind of source (PannerNode parameters; ranks voices too). */
  distance: {
    /** Small sounds: a footfall, a tin knocked over. */
    near: { model: 'inverse', refM: 1, maxM: 40, rolloff: 1.2 },
    /** Voices and creatures. */
    voice: { model: 'inverse', refM: 2, maxM: 80, rolloff: 1 },
    /** Animals, the town's sounds across the valley. */
    far: { model: 'inverse', refM: 8, maxM: 400, rolloff: 0.9 },
    /** The sky (thunder): its loudness comes with the event, so no falloff here. */
    sky: { model: 'inverse', refM: 1000, maxM: 10_000, rolloff: 1 },
  } satisfies Record<string, DistanceSettings>,
  /** Weather beds (P9.3), procedural, on the ambience bus. */
  weather: {
    rain: {
      /** The rain worklet's output into the bus: a storm ≈ −26 dBFS RMS, a drizzle ≈ −39. */
      gain: 0.3,
      /** Leaves and ground by default (0 leaves … 1 tin); zones change it (P9.4). */
      hardness: 0.15,
      /** The intensity eases toward the weather's with this time constant, s. */
      smoothingS: 0.6,
    },
    wind: {
      /** Wind strength (base + gusts, `Wind.at`) that counts as full. */
      fullStrength: 1.3,
      /** A breath of air even when calm (0–1 of full). */
      floor: 0.06,
      /** The body: pink noise through a band that rises with strength, Hz. */
      bodyLowHz: 180,
      bodyHighHz: 650,
      bodyQ: 0.8,
      bodyGain: 0.55,
      /** Leaves and needles hissing in gusts: a highpass, its level rising with strength². */
      rustleHz: 2600,
      rustleGain: 0.12,
      smoothingS: 0.35,
    },
    /** How often the beds follow the weather and wind, Hz. */
    tickHz: 20,
  },
  /** Fear (P9.3, GDD §7.8): the heartbeat, on the sfx bus (the screen's static is the radio's, P9.7). */
  fear: {
    heartbeat: {
      /** Audible from 100 BPM (GDD §7.8), full by `fullBpm`. */
      fromBpm: 100,
      fullBpm: 170,
      /** Peaks near −8 dBFS at full fear: felt more than heard, under the limiter. */
      gain: 0.5,
    },
  },
  /** The radio (P9.7, GDD §7.3, §12): the AM chain's character. */
  radio: {
    lowHz: 300,
    highHz: 3400,
    drive: 2.5,
    staticGain: 0.25,
    staticCurve: 1.5,
    crackle: 35,
    fadingHz: 0.27,
    fadingDepth: 0.75,
    lockKhz: 0.3,
    lostKhz: 6,
    whistleHzPerKhz: 900,
    whistleMaxHz: 3200,
    whistleGain: 0.1,
    smoothingS: 0.06,
  } satisfies RadioTuning,
  voice: {
    /** A radio line keeps the set on this long after it ends (its static settles). */
    radioTailS: 0.6,
    /** Subtitles are re-checked this often (they change only on cue edges), Hz. */
    subtitleHz: 20,
    /**
     * While a line speaks, music and ambience duck (× level), quickly in and slowly back.
     * Ambience at 0.35 (P18.7, measured at the dhaba in a storm, 300–3400 Hz while speaking):
     * at 0.6 close lines sat only 6–11 dB over the rain (1–4 kHz: −2 to +7), a 3 m line 2.5;
     * 0.35 gives each 4.7 dB more. Radio lines (the AM chain's drive) sat at 16 already.
     */
    duck: { music: 0.35, ambience: 0.35, attackS: 0.08, releaseS: 0.5 },
    /** A whole-line subtitle stays this long past the speech, s (P15.8b). */
    lingerS: 0.6,
    /**
     * Recordings decode on first play and stay while recent: past this much decoded speech the
     * least recently played are released, s (every line decoded at once, ~1,150 s, would hold
     * ~220 MB of the 700 MB heap; 300 s is ~55 MB, a chapter's worth).
     */
    keepS: 300,
    /**
     * Placeholder audio for a line with no recording yet (P15.8b): soft blips at a speaking
     * rhythm, as long as the subtitle takes to say. Per speaker, the blip's pitch, Hz.
     */
    placeholder: {
      baseS: 0.7,
      perCharS: 0.055,
      minS: 1.2,
      maxS: 9,
      syllableS: 0.16,
      blipS: 0.07,
      peak: 0.12,
      pitchHz: { low: 150, mid: 210, high: 300, child: 380 },
    },
  },
  /** Debug test tone (`__DS__.audio.tone`, the Audio panel). */
  debugTone: { hz: 440, gain: 0.25 },
  /** Debug test emitter: looped pink noise (`__DS__.spatial.testEmitter`). */
  debugEmitter: { gain: 0.6, seconds: 4 },
} as const;
