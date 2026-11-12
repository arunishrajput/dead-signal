/**
 * Fear, *Dhadkan* (P14.1, GDD §7.8; `game/ai/fear/`). The heart rate is 60–180 BPM: a sustained
 * target from what surrounds the player (darkness, creatures, being alone) plus spikes from what
 * happens (scares, calls, a scream) that fade; the heart eases toward their sum, quicker up than
 * down. Light, a shrine, covered ears and time calm it.
 */
export type FearTuning = {
  readonly bpm: { readonly rest: number; readonly max: number };
  /** The system's rate, Hz (the inputs need a lamp loop and a sight ray). */
  readonly tickHz: number;
  /** Target BPM added on top of `rest` by what surrounds the player. */
  readonly target: {
    /** No light within `darkLightBelow`: no torch, no lamp reaching them (GDD: "no light within 5 m"). */
    readonly dark: number;
    /** A creature this close or closer adds `creatureMax` × (1 − d / `creatureRangeM`)². */
    readonly creatureMax: number;
    readonly creatureRangeM: number;
    /** Seeing a creature, held `seenHoldS` after it's out of sight. */
    readonly seen: number;
    readonly seenHoldS: number;
    /** A creature hunting them (chase). */
    readonly chased: number;
    /** Alone in the dark for long: `alone` × smoothstep(fromS, fullS, alone time). */
    readonly alone: number;
    readonly aloneFromS: number;
    readonly aloneFullS: number;
    /** Covering the ears takes this off the target. */
    readonly earsCovered: number;
  };
  /** Lamp light (`LightManager.lightAt`) at the chest below this counts as dark. */
  readonly darkLightBelow: number;
  /** Alone time falls this many times faster than it builds while lit or safe. */
  readonly aloneRecoverRate: number;
  /** Time constants of the heart toward its target, s: rising, falling, and falling in comfort. */
  readonly tau: {
    readonly rise: number;
    readonly fall: number;
    readonly fallLit: number;
    readonly fallSafe: number;
    readonly fallEars: number;
  };
  /** Spikes fade with these time constants, s. */
  readonly spikeTau: { readonly normal: number; readonly safe: number; readonly ears: number };
  /** The largest spike at once, BPM (several scares at once don't stack past it). */
  readonly spikeMax: number;
  /** Spikes from events, BPM. */
  readonly impulse: {
    /** A scare with no amount of its own (P14.3's `ScareDef.fear` overrides). */
    readonly scare: number;
    /** A creature turned to hunting (chase). */
    readonly chaseBegan: number;
    /** A creature caught them (the scream). */
    readonly caught: number;
    /** The lure's cry. */
    readonly cry: number;
    /** A door slammed within `doorSlamM`. */
    readonly doorSlam: number;
    readonly doorSlamM: number;
    /** Lightning: × the strike's intensity, within `lightningM`. */
    readonly lightning: number;
    readonly lightningM: number;
  };
  /** Within this of a lit Deep Sthaan's diya, or inside a lit diya's circle, is safe, m. */
  readonly shrineRadiusM: number;
  /** Seeing creatures: how far by torchlight, in the dark, and the view's half-angle. */
  readonly sight: { readonly litM: number; readonly darkM: number; readonly halfAngleDeg: number };
  /** Camera sway (GDD: "slight"), radians at the max BPM, from `fromBpm`. */
  readonly sway: { readonly fromBpm: number; readonly maxDeg: number };
  /** The Director's hallucination chance (apparitions that aren't there), per minute. */
  readonly hallucination: { readonly fromBpm: number; readonly perMinAtMax: number };
  /** Panic (GDD §7.8): at `atBpm`+, loss of fine control for `durationS`. */
  readonly panic: {
    readonly atBpm: number;
    readonly durationS: number;
    /** Not again within this, s. */
    readonly cooldownS: number;
    /** Look input is scaled by this while panicking. */
    readonly lookScale: number;
    /** The camera's jerk toward the last sound turns this share of the way there, over `jerkS`. */
    readonly jerkShare: number;
    readonly jerkS: number;
    /** Only sounds this recent and near count. */
    readonly soundMaxAgeS: number;
    readonly soundMaxM: number;
    /** The chance the torch's beam flickers off. */
    readonly torchDropChance: number;
  };
};

export const FEAR_TUNING: FearTuning = {
  bpm: { rest: 60, max: 180 },
  tickHz: 10,
  target: {
    dark: 18,
    creatureMax: 55,
    creatureRangeM: 40,
    seen: 35,
    seenHoldS: 4,
    chased: 30,
    alone: 14,
    aloneFromS: 120,
    aloneFullS: 480,
    earsCovered: 12,
  },
  darkLightBelow: 0.12,
  aloneRecoverRate: 4,
  tau: { rise: 1.6, fall: 12, fallLit: 7, fallSafe: 3.5, fallEars: 6 },
  spikeTau: { normal: 10, safe: 3, ears: 5 },
  spikeMax: 70,
  impulse: {
    scare: 18,
    chaseBegan: 25,
    caught: 80,
    cry: 8,
    doorSlam: 14,
    doorSlamM: 20,
    lightning: 6,
    lightningM: 400,
  },
  shrineRadiusM: 6,
  sight: { litM: 30, darkM: 12, halfAngleDeg: 40 },
  sway: { fromBpm: 130, maxDeg: 0.7 },
  hallucination: { fromBpm: 110, perMinAtMax: 1.5 },
  panic: {
    atBpm: 170,
    durationS: 1.2,
    cooldownS: 20,
    lookScale: 0.35,
    jerkShare: 0.6,
    jerkS: 0.22,
    soundMaxAgeS: 6,
    soundMaxM: 40,
    torchDropChance: 0.35,
  },
};
