import type { AmbienceDef, AmbienceZone } from '@content/schemas/ambience.schema';
import { AMBIENCE_ZONES } from '@content/schemas/ambience.schema';
import type { WorldLayout } from '@content/schemas/world.schema';
import { BIOMES } from '@content/schemas/world.schema';
import { parseHhmm } from '@engine/core/clock';

/** How much of each ambience zone the listener is in (0–1 each; biomes sum to 1 outdoors). */
export type ZoneWeights = Record<AmbienceZone, number>;

export function createZoneWeights(): ZoneWeights {
  const out = {} as ZoneWeights; // filled with every zone just below
  for (const zone of AMBIENCE_ZONES) out[zone] = 0;
  return out;
}

const smoothstep = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** Distance from (x, z) to a polyline of `[x, z, …]` points, m. */
export function distanceToPolyline(
  points: readonly (readonly number[])[],
  x: number,
  z: number,
): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    if (!a || !b) continue;
    const ax = a[0] ?? 0;
    const az = a[1] ?? 0;
    const dx = (b[0] ?? 0) - ax;
    const dz = (b[1] ?? 0) - az;
    const len2 = dx * dx + dz * dz;
    const t = len2 > 0 ? Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}

export type ZoneSampler = (x: number, z: number, interior: number, out: ZoneWeights) => ZoneWeights;

/**
 * Zone weights at a point (P9.4): the open world's biomes blended exactly as the terrain blends
 * their ground (the default biome, then each zone mixed in by 1 − smoothstep(radius, radius +
 * blend, distance)), the river's banks by distance to its course, and `interior` (from the
 * ambient volumes). Inside, the outdoor zones fade by the interior weight. Without a world
 * (test levels) only `interior` is ever set. Allocation-free.
 */
export function createZoneSampler(
  layout: WorldLayout | null,
  river: AmbienceDef['river'],
): ZoneSampler {
  return (x, z, interior, out) => {
    for (const zone of AMBIENCE_ZONES) out[zone] = 0;
    out.interior = Math.min(1, Math.max(0, interior));
    if (!layout) return out;
    const { biomes } = layout;
    out[biomes.default] = 1;
    for (const zone of biomes.zones) {
      const d = Math.hypot(x - zone.center[0], z - zone.center[1]);
      const w = 1 - smoothstep(zone.radiusM, zone.radiusM + zone.blendM, d);
      if (w <= 0) continue;
      for (const b of BIOMES) out[b] = out[b] * (1 - w) + (b === zone.biome ? w : 0);
    }
    out.river =
      1 - smoothstep(river.nearM, river.farM, distanceToPolyline(layout.river.points, x, z));
    const outdoors = 1 - out.interior;
    for (const b of BIOMES) out[b] *= outdoors;
    out.river *= outdoors;
    return out;
  };
}

/** 0 by day … 1 at night, easing through dusk and dawn (`AmbienceDef['night']`, HH:MM). */
export function nightLevel(minuteOfDay: number, night: AmbienceDef['night']): number {
  const m = ((minuteOfDay % 1440) + 1440) % 1440;
  const duskFrom = parseHhmm(night.duskFrom);
  const duskTo = parseHhmm(night.duskTo);
  const dawnFrom = parseHhmm(night.dawnFrom);
  const dawnTo = parseHhmm(night.dawnTo);
  if (m >= duskFrom) return smoothstep(duskFrom, duskTo, m);
  if (m <= dawnTo) return 1 - smoothstep(dawnFrom, dawnTo, m);
  return 0;
}

type LayerDef = {
  readonly zones: Partial<Record<AmbienceZone, number>>;
  readonly day: number;
  readonly night: number;
  readonly rain: number;
};

/** A layer's level (0 … ~1.5): its zones' weights, by the time of night and the rain. */
export function layerLevel(def: LayerDef, w: ZoneWeights, night: number, rain: number): number {
  let zones = 0;
  for (const zone of AMBIENCE_ZONES) zones += (def.zones[zone] ?? 0) * w[zone];
  const time = def.day + (def.night - def.day) * night;
  return zones * time * Math.max(0, 1 + rain * def.rain);
}

/** Rain's hardness at the listener: the default, moved toward each zone's by its weight. */
export function rainHardness(def: AmbienceDef['rainHardness'], w: ZoneWeights): number {
  let h = def.default;
  for (const zone of AMBIENCE_ZONES) {
    const zh = def.zones[zone];
    if (zh !== undefined) h += (zh - def.default) * w[zone];
  }
  return Math.min(1, Math.max(0, h));
}

/**
 * A one-shot's clock: it counts `untilS` down at `level` (a half-weight zone calls half as often)
 * and reports when it's due. The caller re-arms it with `between(everyS)`.
 */
export function shotDue(state: { untilS: number }, dtS: number, level: number): boolean {
  if (level <= 0) return false;
  state.untilS -= dtS * Math.min(1, level);
  return state.untilS <= 0;
}
