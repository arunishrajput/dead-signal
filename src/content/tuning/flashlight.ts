/**
 * The torch (GDD §7.2): a 1997 steel torch with a warm beam, a battery that flickers when low,
 * shake-to-recover and a focus beam. Angles are full cone angles in degrees.
 */
export type FlashlightTuning = {
  /** 3000 K incandescent, as sRGB. */
  readonly color: string;
  /** Luminous intensity in candela at full charge (three's physical units). */
  readonly intensityCd: number;
  /** The main beam (GDD §7.2). */
  readonly coneDeg: number;
  readonly rangeM: number;
  /**
   * The light's cone is this many times the beam's: the cookie keeps the beam inside and a dim
   * spill around it, as a real reflector torch throws.
   */
  readonly spillScale: number;
  /** Spill brightness relative to the beam. */
  readonly spillLevel: number;
  /** Soft outer edge of the spill, as a share of the light's cone. */
  readonly penumbra: number;
  readonly focus: {
    readonly coneDeg: number;
    readonly rangeM: number;
    /** The same light squeezed into a narrower cone is brighter. */
    readonly intensityScale: number;
    readonly drainScale: number;
    /** Time to narrow or widen the beam. */
    readonly blendS: number;
  };
  readonly battery: {
    /** Seconds of light in one full cell. */
    readonly cellS: number;
    /** Below this charge the beam flickers (and dims). */
    readonly flickerBelow: number;
    /** Brightness left at an empty-but-not-dead cell, before flicker. */
    readonly lowDim: number;
  };
  readonly flicker: {
    /** Flicker events are drawn this many times a second. */
    readonly rateHz: number;
    /** Chance of a dropout per draw, at the flicker threshold and at empty. */
    readonly chanceAtThreshold: number;
    readonly chanceAtEmpty: number;
    /** Brightness during a dropout. */
    readonly dropoutLevel: number;
  };
  /** Photosensitivity mode (GDD §11): slower, shallower flicker, out of the 3–60 Hz band. */
  readonly gentleFlicker: { readonly rateHz: number; readonly dropoutLevel: number };
  readonly shake: {
    /** This many flashlight presses within `windowS` count as a shake. */
    readonly presses: number;
    readonly windowS: number;
    readonly boostS: number;
    readonly cooldownS: number;
  };
  /**
   * The eye adapting to what the torch lights (P18.7). The night's exposure is fixed by the sun,
   * so a beam that reaches 20 m would blow a wall at 2 m out to white (AgX clips at 16 in scene
   * light; pale plaster at 1.8 m under 220 cd is ~30). The torch meters what it lights: rays along
   * its axis and a ring around it, the log-average of the illuminance where they land. Above
   * `aboveLux` it takes away `strength` of the excess (in stops) from its own intensity.
   */
  readonly adapt: {
    readonly aboveLux: number;
    /** 0 no adaptation, 1 the metered light held at `aboveLux`. */
    readonly strength: number;
    /** The ring's rays sit at this share of the beam's half-angle. */
    readonly ringShare: number;
    readonly ringRays: number;
    /** The axis ray's weight; the ring shares the rest. */
    readonly centreWeight: number;
    /** Hits nearer than this count as this near (a hand against a wall). */
    readonly minDistM: number;
    /** Time constants: adapting to a brighter view (fast), back to a darker one (slower). */
    readonly brighterS: number;
    readonly darkerS: number;
  };
  /** Panic's dropped beam (P14.1, GDD §7.8): it flickers out over `flickerS` at `rateHz`, then off. */
  readonly drop: { readonly flickerS: number; readonly rateHz: number };
  readonly rig: {
    /** Torch position relative to the eye: right, up, forward (m). */
    readonly handOffsetM: readonly [number, number, number];
    /** The beam follows the view on a critically damped spring this stiff (rad/s). */
    readonly lagRadPerS: number;
    /** Walking sway of the beam (degrees at walk speed, scaled with the head-bob). */
    readonly swayDeg: number;
    /** Slow idle drift of the hand (degrees, period in seconds). */
    readonly idleDriftDeg: number;
    readonly idlePeriodS: number;
  };
};

export const FLASHLIGHT_TUNING: FlashlightTuning = {
  color: '#ffb46b',
  intensityCd: 220,
  coneDeg: 28,
  rangeM: 22,
  spillScale: 1.7,
  spillLevel: 0.16,
  penumbra: 0.25,
  focus: { coneDeg: 12, rangeM: 32, intensityScale: 3.5, drainScale: 3, blendS: 0.15 },
  battery: { cellS: 360, flickerBelow: 0.15, lowDim: 0.55 },
  flicker: { rateHz: 18, chanceAtThreshold: 0.04, chanceAtEmpty: 0.4, dropoutLevel: 0.08 },
  gentleFlicker: { rateHz: 3, dropoutLevel: 0.6 },
  shake: { presses: 3, windowS: 1, boostS: 6, cooldownS: 30 },
  adapt: {
    aboveLux: 10,
    strength: 0.9,
    ringShare: 0.6,
    ringRays: 4,
    centreWeight: 0.4,
    minDistM: 0.3,
    brighterS: 0.1,
    darkerS: 0.4,
  },
  drop: { flickerS: 0.6, rateHz: 14 },
  rig: {
    handOffsetM: [0.22, -0.2, 0.15],
    lagRadPerS: 16,
    swayDeg: 1.2,
    idleDriftDeg: 0.6,
    idlePeriodS: 4.5,
  },
};
