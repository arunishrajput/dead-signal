/**
 * The maths of a creature's senses (ARCHITECTURE §15): sight cones and ranges, hearing with
 * occlusion, an awareness value that fills and decays, and how lit the target is. Pure and
 * allocation-free: the perception system (game) gathers the inputs (rays, noises, lights) and
 * keeps the results in each creature's memory. Game-agnostic: the tuning types are defined here
 * and the game's creature content satisfies them.
 *
 * Yaw convention (three.js `rotation.y`, the player pose's): yaw 0 faces −z and a positive yaw
 * turns left (counter-clockwise seen from above), so the forward vector is (−sin yaw, 0, −cos yaw).
 */

export type Vec3Like = { readonly x: number; readonly y: number; readonly z: number };

export type SightTuning = {
  /** Full cone angle, degrees (GDD: 75). */
  readonly coneDeg: number;
  /** Range against an unlit, standing target, m (GDD: 30). */
  readonly rangeM: number;
  /** Range when the target's light is on / they stand in light, m (GDD: 40). */
  readonly litRangeM: number;
  /** Range against a crouched target in darkness, m (GDD: 6). */
  readonly crouchDarkRangeM: number;
  /** Seen at the cone's edge counts this much (1 at its centre), so the edge fills slowly. */
  readonly edgeWeight: number;
  /** Within this distance a target is noticed whatever the cone (touching distance), m. */
  readonly closeM: number;
};

export type HearingTuning = {
  /** Multiplies every noise radius (GDD: Chudail 1.3). */
  readonly radiusScale: number;
  /** Each blocked occlusion ray shrinks the effective radius by this factor (0–1). */
  readonly occlusionFactor: number;
};

export type AwarenessTuning = {
  /** Awareness gained per second at full sight (centre of the cone, close), 0–1 scale. */
  readonly sightGainPerS: number;
  /** Sight gain falls off with distance: gain × (1 − d/range)^falloffPow (≥ a floor). */
  readonly distanceFalloffPow: number;
  /**
   * The floor of that falloff: a target anywhere inside the range is seen at least this much
   * (0–1), so the far end of the range still fills, slowly. Beyond the range it is 0.
   */
  readonly distanceFloor: number;
  /** One noise heard at full strength adds this much at once. */
  readonly hearingImpulse: number;
  /** Seconds without a stimulus before awareness starts to decay. */
  readonly holdS: number;
  /** Decay per second after the hold. */
  readonly decayPerS: number;
  /** Thresholds the brain reads: suspicious (investigate), alerted (chase). 0 < suspicious < alerted ≤ 1. */
  readonly suspicious: number;
  readonly alerted: number;
};

/** What the perceiver knows about how visible the target is right now. */
export type TargetVisibility = {
  /** 0 (pitch dark) … 1 (torch on, or standing under a lamp). */
  readonly light01: number;
  readonly crouched: boolean;
};

/** A level drops only once awareness falls below its threshold × this (the brief's contract). */
export const AWARENESS_HYSTERESIS = 0.8;

const DEG_TO_RAD = Math.PI / 180;

const clamp01 = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * Sight range against this target: `rangeM` in darkness up to `litRangeM` in full light; a
 * crouched target starts from `crouchDarkRangeM` instead (crouching in the dark hides you, a lit
 * torch gives you away all the same). Linear in `light01`, so a light coming on never pops.
 */
export function sightRangeM(t: SightTuning, v: TargetVisibility): number {
  const light = clamp01(v.light01);
  return lerp(v.crouched ? t.crouchDarkRangeM : t.rangeM, t.litRangeM, light);
}

/**
 * Is `target` inside the horizontal cone (half angle `coneDeg` / 2) around the forward yaw? Height
 * doesn't matter (a creature looks up and down freely); a target straight above or on the eye
 * counts as inside. The edge itself is inside.
 */
export function inCone(
  eye: Vec3Like,
  forwardYawRad: number,
  target: Vec3Like,
  coneDeg: number,
): boolean {
  const dx = target.x - eye.x;
  const dz = target.z - eye.z;
  const len = Math.hypot(dx, dz);
  if (len === 0) return true;
  const dot = -Math.sin(forwardYawRad) * dx - Math.cos(forwardYawRad) * dz;
  // A tiny epsilon keeps a target exactly on the edge inside despite rounding.
  return dot >= len * Math.cos(coneDeg * 0.5 * DEG_TO_RAD) - 1e-9 * len;
}

/**
 * 0 outside the cone or beyond `rangeM`; else the sight weight 0–1: by angle from 1 at the cone's
 * centre to `edgeWeight` at its edge (linear), times the distance falloff
 * max(floor, (1 − d/range)^pow). Within `closeM` it is 1 whatever the cone. Distance is 3D (a
 * target up a slope is as far as it is); the cone is horizontal. Pure: no line of sight.
 */
export function sightWeight(
  t: SightTuning,
  a: AwarenessTuning,
  eye: Vec3Like,
  forwardYawRad: number,
  target: Vec3Like,
  rangeM: number,
): number {
  const dx = target.x - eye.x;
  const dy = target.y - eye.y;
  const dz = target.z - eye.z;
  const d = Math.hypot(dx, dy, dz);
  if (d <= t.closeM) return 1;
  if (d > rangeM || rangeM <= 0) return 0;
  const flat = Math.hypot(dx, dz);
  const halfRad = t.coneDeg * 0.5 * DEG_TO_RAD;
  let angleW = 1;
  if (flat > 0) {
    const cos = (-Math.sin(forwardYawRad) * dx - Math.cos(forwardYawRad) * dz) / flat;
    const angle = Math.acos(cos <= -1 ? -1 : cos >= 1 ? 1 : cos);
    if (angle > halfRad + 1e-9) return 0;
    angleW = lerp(1, t.edgeWeight, halfRad > 0 ? Math.min(1, angle / halfRad) : 0);
  }
  const falloff = Math.max(a.distanceFloor, (1 - d / rangeM) ** a.distanceFalloffPow);
  return angleW * falloff;
}

/**
 * Strength 0–1 a noise of `radiusM` at `distanceM` is heard with: the radius is scaled by the
 * hearer's `radiusScale` and shrunk by `occlusionFactor` per blocked ray (`blockedRays` of
 * `totalRays`; no rays cast means no occlusion), then strength falls linearly from 1 at the
 * source to 0 at the effective radius. 0 when out of range.
 */
export function hearingStrength(
  h: HearingTuning,
  radiusM: number,
  distanceM: number,
  blockedRays: number,
  totalRays: number,
): number {
  const blocked = totalRays > 0 ? Math.min(Math.max(blockedRays, 0), totalRays) : 0;
  const effectiveM = radiusM * h.radiusScale * h.occlusionFactor ** blocked;
  if (effectiveM <= 0 || distanceM >= effectiveM) return 0;
  return clamp01(1 - Math.max(distanceM, 0) / effectiveM);
}

/**
 * Advances awareness over `dtS`. `sight` is this tick's {@link sightWeight} (0 when unseen or line
 * of sight is blocked) and fills at `sightGainPerS` per second; `heard` is the strongest
 * {@link hearingStrength} this tick (0 if none) and adds `hearingImpulse` × heard at once.
 * `sinceStimulusS` is the time since the last stimulus **at the end of this tick** (the caller
 * resets it to 0 on a stimulus, or adds `dtS` first): only the part of `dtS` beyond `holdS`
 * decays, at `decayPerS`. Linear in time, so it is frame-rate independent. Returns 0–1.
 */
export function integrateAwareness(
  a: AwarenessTuning,
  awareness: number,
  sight: number,
  heard: number,
  dtS: number,
  sinceStimulusS: number,
): number {
  const dt = dtS > 0 ? dtS : 0;
  let next = awareness;
  if (sight > 0) next += clamp01(sight) * a.sightGainPerS * dt;
  if (heard > 0) next += clamp01(heard) * a.hearingImpulse;
  if (sight <= 0 && heard <= 0) {
    // Decay only for the time this tick spent past the hold.
    const decayS = Math.min(dt, Math.max(0, sinceStimulusS - a.holdS));
    next -= a.decayPerS * decayS;
  }
  return clamp01(next);
}

/**
 * 0 calm, 1 suspicious, 2 alerted. Rising crosses a threshold at once; falling drops a level only
 * below that level's threshold × {@link AWARENESS_HYSTERESIS}, so a value hovering at a threshold
 * doesn't flicker the brain between states.
 */
export function awarenessLevel(
  a: AwarenessTuning,
  awareness: number,
  previous: 0 | 1 | 2,
): 0 | 1 | 2 {
  if (awareness >= a.alerted) return 2;
  if (previous === 2 && awareness >= a.alerted * AWARENESS_HYSTERESIS) return 2;
  if (awareness >= a.suspicious) return 1;
  if (previous >= 1 && awareness >= a.suspicious * AWARENESS_HYSTERESIS) return 1;
  return 0;
}

/**
 * How lit the player is, 0–1. A torch that's on (the focus beam too) is 1: it gives you away
 * (GDD §7.2). Otherwise each local light adds `intensity01` × (1 − (d/range)²)² (a smooth window,
 * 1 under the lamp, 0 at its range) and the ambient term (moonlight, a lightning flash) joins
 * them; contributions combine as 1 − Π(1 − c), so two half-lit sources make 0.75, never above 1.
 * Pure; the caller gathers the inputs (the nearest few lamps).
 */
export function lightExposure(input: {
  readonly torchOn: boolean;
  readonly lamps: readonly {
    readonly distanceM: number;
    readonly rangeM: number;
    readonly intensity01: number;
  }[];
  readonly ambient01: number;
}): number {
  if (input.torchOn) return 1;
  let dark = 1 - clamp01(input.ambient01);
  const { lamps } = input;
  for (let i = 0; i < lamps.length; i++) {
    const lamp = lamps[i];
    if (!lamp || lamp.rangeM <= 0 || lamp.distanceM >= lamp.rangeM) continue;
    const r = Math.max(lamp.distanceM, 0) / lamp.rangeM;
    const w = 1 - r * r;
    dark *= 1 - clamp01(lamp.intensity01) * w * w;
  }
  return clamp01(1 - dark);
}
