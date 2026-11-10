import type { AwarenessTuning } from '@engine/ai/perception';
import { awarenessLevel, integrateAwareness } from '@engine/ai/perception';

/**
 * A creature's blackboard (ARCHITECTURE §15): what it knows about the player right now. One per
 * creature, mutable hot data owned by the creature systems (never React state or a store), reset
 * on despawn. Written by perception (P13.7), read by the brain.
 */

/** How the creature came to know where the player is: its eyes, its ears, or another's word (the Director, the pack). */
export type StimulusKind = 'seen' | 'heard' | 'told';

/** A noise heard, as the ring hands it out (reuse one per reader). */
export type HeardNoise = { x: number; y: number; z: number; strength: number; atS: number };

/** The last few noises heard, a fixed ring (no allocation per push). */
export type HeardRing = {
  push(x: number, y: number, z: number, strength: number, atS: number): void;
  /** The newest noise, written to `out`; false when none. */
  latest(out: HeardNoise): boolean;
  /** The `i`-th newest (0: the latest), written to `out`; false past the oldest. */
  at(i: number, out: HeardNoise): boolean;
  readonly count: number;
  clear(): void;
};

export type LastKnown = { x: number; y: number; z: number; atS: number; kind: StimulusKind };

export type CreatureMemory = {
  /** 0–1, integrated by the perception system ({@link updateAwareness}). */
  awareness: number;
  /** Calm / suspicious / alerted (`awarenessLevel`, with hysteresis). */
  level: 0 | 1 | 2;
  /** Seconds since the last sight or sound of the player (Infinity: none yet). */
  sinceStimulusS: number;
  /** Last place the target was known to be, and how (null: never). */
  lastKnown: LastKnown | null;
  /** Sim time the player was last seen (−Infinity if never). */
  lastSeenAtS: number;
  /** The last N noises heard, newest first through `latest` / `at`, with strength. */
  readonly heard: HeardRing;
  /** Hide spot EntityIds she has seen the player enter (and when), for a sure search. */
  seenEntering: Map<string, number>;
  reset(): void;
};

/** Noises remembered per creature unless the caller says otherwise. */
export const DEFAULT_HEARD_CAPACITY = 8;

function createHeardRing(capacity: number): HeardRing {
  if (!Number.isInteger(capacity) || capacity < 1) {
    throw new Error(`heard capacity must be a positive integer, got ${capacity}`);
  }
  // x, y, z, strength, atS per slot.
  const data = new Float64Array(capacity * 5);
  let head = 0;
  let count = 0;
  const ring: HeardRing = {
    push(x, y, z, strength, atS) {
      const o = head * 5;
      data[o] = x;
      data[o + 1] = y;
      data[o + 2] = z;
      data[o + 3] = strength;
      data[o + 4] = atS;
      head = (head + 1) % capacity;
      if (count < capacity) count += 1;
    },
    latest: (out) => ring.at(0, out),
    at(i, out) {
      if (i < 0 || i >= count) return false;
      const o = ((head - 1 - i + capacity) % capacity) * 5;
      out.x = data[o] ?? 0;
      out.y = data[o + 1] ?? 0;
      out.z = data[o + 2] ?? 0;
      out.strength = data[o + 3] ?? 0;
      out.atS = data[o + 4] ?? 0;
      return true;
    },
    get count() {
      return count;
    },
    clear() {
      head = 0;
      count = 0;
    },
  };
  return ring;
}

export function createCreatureMemory(heardCapacity = DEFAULT_HEARD_CAPACITY): CreatureMemory {
  const memory: CreatureMemory = {
    awareness: 0,
    level: 0,
    sinceStimulusS: Number.POSITIVE_INFINITY,
    lastKnown: null,
    lastSeenAtS: Number.NEGATIVE_INFINITY,
    heard: createHeardRing(heardCapacity),
    seenEntering: new Map(),
    reset() {
      memory.awareness = 0;
      memory.level = 0;
      memory.sinceStimulusS = Number.POSITIVE_INFINITY;
      memory.lastKnown = null;
      memory.lastSeenAtS = Number.NEGATIVE_INFINITY;
      memory.heard.clear();
      memory.seenEntering.clear();
    },
  };
  return memory;
}

/**
 * The player was at (x, y, z) at `atS`, known by `kind`: becomes the last known place unless the
 * memory already holds something newer (word of an older sighting doesn't overwrite a fresh one).
 * A sighting also stamps `lastSeenAtS`. Reuses the last-known object after the first.
 */
export function remember(
  memory: CreatureMemory,
  kind: StimulusKind,
  x: number,
  y: number,
  z: number,
  atS: number,
): void {
  if (kind === 'seen' && atS > memory.lastSeenAtS) memory.lastSeenAtS = atS;
  const known = memory.lastKnown;
  if (!known) {
    memory.lastKnown = { x, y, z, atS, kind };
    return;
  }
  if (atS < known.atS) return;
  known.x = x;
  known.y = y;
  known.z = z;
  known.atS = atS;
  known.kind = kind;
}

/**
 * One perception tick over `dtS`: `sight` is this tick's sight weight (0 unseen), `heard` the
 * strongest hearing strength (0 none). Keeps `sinceStimulusS` (0 on a stimulus, else growing),
 * integrates awareness and settles the level. Returns the level. Allocation-free.
 */
export function updateAwareness(
  memory: CreatureMemory,
  tuning: AwarenessTuning,
  sight: number,
  heard: number,
  dtS: number,
): 0 | 1 | 2 {
  memory.sinceStimulusS = sight > 0 || heard > 0 ? 0 : memory.sinceStimulusS + Math.max(0, dtS);
  memory.awareness = integrateAwareness(
    tuning,
    memory.awareness,
    sight,
    heard,
    dtS,
    memory.sinceStimulusS,
  );
  memory.level = awarenessLevel(tuning, memory.awareness, memory.level);
  return memory.level;
}
