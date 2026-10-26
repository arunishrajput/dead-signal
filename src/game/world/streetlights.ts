import type { StreetlightTuning } from '@content/tuning/streetlights';
import { hash01 } from '@engine/render/flicker';
import { frameAt } from './roads';
import type { PolePlace } from './roadside';
import type { OpenWorld } from './world-level';

export type StreetlightState = 'dead' | 'failing' | 'buzz' | 'steady';

/** One lamp on a pole: the pole's foot, the lamp head, the way the bracket reaches, its state. */
export type StreetlightPlace = {
  readonly road: string;
  /** Metres along its road. */
  readonly s: number;
  readonly pole: readonly [number, number, number];
  readonly head: readonly [number, number, number];
  /** Unit (x, z) from the pole toward the road. */
  readonly out: readonly [number, number];
  readonly state: StreetlightState;
  /** Its flicker's own variation. */
  readonly seed: number;
};

/** Arc length along a road of the point on it nearest (x, z). */
export function arcLengthAt(
  road: OpenWorld['terrain']['roads'][number],
  x: number,
  z: number,
): number {
  const { line } = road;
  let best = Number.POSITIVE_INFINITY;
  let bestS = 0;
  for (let i = 0; i < line.count - 1; i++) {
    const x0 = line.x[i] ?? 0;
    const z0 = line.z[i] ?? 0;
    const dx = (line.x[i + 1] ?? x0) - x0;
    const dz = (line.z[i + 1] ?? z0) - z0;
    const len2 = dx * dx + dz * dz || 1;
    const t = Math.min(1, Math.max(0, ((x - x0) * dx + (z - z0) * dz) / len2));
    const d = Math.hypot(x0 + dx * t - x, z0 + dz * t - z);
    if (d < best) {
      best = d;
      const s0 = line.s[i] ?? 0;
      bestS = s0 + ((line.s[i + 1] ?? s0) - s0) * t;
    }
  }
  return bestS;
}

/** A lamp's state from the tuning's shares, by a hash of its index (the same every run). */
export function stateOf(index: number, shares: StreetlightTuning['states']): StreetlightState {
  const h = hash01(index, shares.salt);
  if (h < shares.dead) return 'dead';
  if (h < shares.dead + shares.failing) return 'failing';
  if (h < shares.dead + shares.failing + shares.buzz) return 'buzz';
  return 'steady';
}

/**
 * Streetlights (P6.7): a lamp on every electric pole (P5.7's power line) inside the tuning's
 * stretches, its bracket reaching out over the road. Pure.
 */
export function planStreetlights(
  world: OpenWorld,
  poles: readonly PolePlace[],
  tuning: StreetlightTuning,
): StreetlightPlace[] {
  const { layout, terrain } = world;
  const lamps: StreetlightPlace[] = [];
  for (const pole of poles) {
    const k = layout.roads.findIndex((r) => r.id === pole.road);
    const road = terrain.roads[k];
    if (!road) continue;
    const length = road.line.lengthM;
    const s = arcLengthAt(road, pole.x, pole.z);
    const inside = tuning.stretches.some((st) => {
      if (st.road !== pole.road) return false;
      const from = st.fromM < 0 ? length + st.fromM : st.fromM;
      const to = st.toM < 0 ? length + st.toM : st.toM;
      return s >= from && s <= to;
    });
    if (!inside) continue;
    const f = frameAt(road, s);
    const dx = f.x - pole.x;
    const dz = f.z - pole.z;
    const d = Math.hypot(dx, dz) || 1;
    const out = [dx / d, dz / d] as const;
    const { heightM, reachM, riseM } = tuning.bracket;
    const index = lamps.length;
    lamps.push({
      road: pole.road,
      s,
      pole: [pole.x, pole.y, pole.z],
      head: [pole.x + out[0] * reachM, pole.y + heightM + riseM, pole.z + out[1] * reachM],
      out,
      state: stateOf(index, tuning.states),
      seed: Math.floor(hash01(index, 0x7a3) * 1e6),
    });
  }
  return lamps;
}

/** What the controller needs of a lamp's light (`LocalLight`). */
export type LampHandle = {
  readonly on: boolean;
  setOn(on: boolean, fadeS?: number): void;
  die(durationS?: number): void;
};

export type DieTowardOptions = {
  /** Only lamps this near the target go out, m. */
  readonly radiusM?: number;
  /** Between one lamp dying and the next, s. */
  readonly intervalS?: number;
  /** How long each death stutters, s. */
  readonly stutterS?: number;
};

/**
 * The streetlights' Director-facing controls (P6.7, GDD §9.1 "a streetlight dies in sequence
 * toward you"): `dieToward` puts out the lit lamps near a point one after another, the farthest
 * first, so the dark walks up to the player; `revive` relights every lamp that isn't dead by
 * design. Call `update` once a frame (simulation time).
 */
export type StreetlightController = {
  dieToward(x: number, z: number, options?: DieTowardOptions): number;
  revive(fadeS?: number): void;
  /** Lamps still queued to die. */
  readonly pending: number;
  update(dtS: number): void;
};

export function createStreetlightController(
  lamps: readonly StreetlightPlace[],
  handles: readonly LampHandle[],
): StreetlightController {
  const queue: number[] = [];
  let intervalS = 0.6;
  let stutterS = 1.2;
  let waitS = 0;
  return {
    dieToward(x, z, options = {}) {
      const radius = options.radiusM ?? 120;
      intervalS = options.intervalS ?? 0.6;
      stutterS = options.stutterS ?? 1.2;
      const near = lamps
        .map((l, i) => ({ i, d: Math.hypot(l.head[0] - x, l.head[2] - z) }))
        .filter(({ i, d }) => d <= radius && handles[i]?.on === true && !queue.includes(i))
        .sort((a, b) => b.d - a.d);
      for (const { i } of near) queue.push(i);
      if (queue.length === near.length) waitS = 0;
      return near.length;
    },
    revive(fadeS = 1.5) {
      queue.length = 0;
      lamps.forEach((l, i) => {
        if (l.state !== 'dead') handles[i]?.setOn(true, fadeS);
      });
    },
    get pending() {
      return queue.length;
    },
    update(dtS) {
      if (queue.length === 0) return;
      waitS -= dtS;
      if (waitS > 0) return;
      const next = queue.shift();
      if (next !== undefined) handles[next]?.die(stutterS);
      waitS = intervalS;
    },
  };
}

/**
 * Whether a lamp burns at a time of day (minutes after midnight): from its own switch-on (the
 * schedule's `onMin` plus its stagger, by its seed) until the schedule's `offMin`. Pure.
 */
export function burnsAt(
  minuteOfDay: number,
  seed: number,
  schedule: StreetlightTuning['schedule'],
): boolean {
  const on = schedule.onMin + hash01(seed, 0x11) * schedule.staggerMin;
  return minuteOfDay >= on || minuteOfDay < schedule.offMin;
}
