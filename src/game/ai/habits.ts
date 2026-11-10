import type { PoiPrefab } from '@content/schemas/prefab.schema';
import type { AiTuning } from '@content/tuning/ai';
import { z } from 'zod';

/**
 * The player's habits (GDD §8.1 "She learns"): which hide spot kinds fooled the creatures, which
 * routes the player repeats, how they use the torch. One per game, shared by every creature and
 * saved in the AI slice, so she learns across nights. The tracker system
 * (`habits.system.ts`) keeps the routes and the torch; the hiding code (P13.7) records hides.
 */

/** A hide spot's kind (GDD §7.5), as the POI prefabs name them. */
export type HideKind = PoiPrefab['hideSpots'][number]['kind'];

export type PlayerHabits = {
  /** Successful hides per spot type (a creature searched near and missed the player there). */
  readonly hidesFooled: Record<HideKind, number>;
  /** Hides per spot type (any outcome). */
  readonly hidesUsed: Record<HideKind, number>;
  /**
   * The hide spots (EntityIds) that fooled a creature (P13.7): she remembers the very spot and
   * always checks it again when it's near a search, on top of the chance for its kind.
   */
  readonly fooledSpots: Set<string>;
  /** Coarse grid of how often the player passes each cell (routes), decayed over time; sparse. Keys `ix,iz`. */
  readonly routes: Map<string, number>;
  /** Fraction of the recent window the torch was on (EMA), and toggles a minute. */
  torchOnShare: number;
  torchTogglesPerMin: number;
};

const zeroCounts = (): Record<HideKind, number> => ({
  almirah: 0,
  'under-charpai': 0,
  'water-tank': 0,
  woodpile: 0,
});

/** Every hide spot kind. */
export const HIDE_KINDS: readonly HideKind[] = Object.keys(zeroCounts()) as HideKind[]; // a Record literal's keys

export function createPlayerHabits(): PlayerHabits {
  return {
    hidesFooled: zeroCounts(),
    hidesUsed: zeroCounts(),
    fooledSpots: new Set(),
    routes: new Map(),
    torchOnShare: 0,
    torchTogglesPerMin: 0,
  };
}

// --- hiding (called by the hiding code, P13.7) ------------------------------------------------

/** The player hid in a spot of this kind (whatever came of it). */
export function recordHide(h: PlayerHabits, kind: HideKind): void {
  h.hidesUsed[kind] += 1;
}

/** A creature searched near the player hidden in a spot of this kind and missed them. */
export function recordFooled(h: PlayerHabits, kind: HideKind): void {
  h.hidesFooled[kind] += 1;
}

/** The spot `id` fooled a creature (remembered for good). */
export function recordFooledSpot(h: PlayerHabits, id: string): void {
  h.fooledSpots.add(id);
}

/** GDD §8.1: the chance she checks a spot of this kind she did NOT see you enter: base + step × fooled, capped. */
export function checkChance(h: PlayerHabits, kind: HideKind, t: AiTuning['learning']): number {
  return Math.min(t.cap, t.base + t.step * h.hidesFooled[kind]);
}

// --- routes -------------------------------------------------------------------------------------

/** The route cell index of a coordinate. */
export const routeCell = (v: number, cellM: number): number => Math.floor(v / cellM);

/** The routes map's key for a cell. */
export const routeKey = (ix: number, iz: number): string => `${ix},${iz}`;

/**
 * The player entered the cell `key`: one more pass. A new cell beyond `maxCells` evicts the
 * faintest one first, so the map stays bounded.
 */
export function recordPass(h: PlayerHabits, key: string, t: AiTuning['routes']): void {
  const count = h.routes.get(key);
  if (count !== undefined) {
    h.routes.set(key, count + 1);
    return;
  }
  if (h.routes.size >= t.maxCells) {
    let faintest: string | null = null;
    let least = Number.POSITIVE_INFINITY;
    for (const [k, n] of h.routes) {
      if (n < least) {
        least = n;
        faintest = k;
      }
    }
    if (faintest !== null) h.routes.delete(faintest);
  }
  h.routes.set(key, 1);
}

/**
 * Fades every route by e^(−decayPerMin × dtS / 60) and forgets cells below `pruneBelow`. Runs at
 * the tracker's rate over at most `maxCells` entries; `Map.forEach` with a hoisted callback keeps
 * it allocation-free.
 */
export function decayRoutes(h: PlayerHabits, dtS: number, t: AiTuning['routes']): void {
  if (dtS <= 0 || h.routes.size === 0) return;
  decay.factor = Math.exp((-t.decayPerMin * dtS) / 60);
  decay.pruneBelow = t.pruneBelow;
  decay.routes = h.routes;
  h.routes.forEach(fadeRoute);
  decay.routes = null;
}

const decay: { factor: number; pruneBelow: number; routes: Map<string, number> | null } = {
  factor: 1,
  pruneBelow: 0,
  routes: null,
};

function fadeRoute(count: number, key: string): void {
  const routes = decay.routes;
  if (!routes) return;
  const next = count * decay.factor;
  // Deleting the entry being visited is safe in Map.forEach.
  if (next < decay.pruneBelow) routes.delete(key);
  else routes.set(key, next);
}

/** 0–1: how habitual the route through (x, z) is (for ambushes, P13.7/P14): n / (n + habitPasses). */
export function routeHabit(h: PlayerHabits, x: number, z: number, t: AiTuning['routes']): number {
  const n = h.routes.get(routeKey(routeCell(x, t.cellM), routeCell(z, t.cellM))) ?? 0;
  return n > 0 ? n / (n + t.habitPasses) : 0;
}

// --- the torch ----------------------------------------------------------------------------------

/** Advances the torch averages over `dtS` with the torch `on` (or off) throughout. */
export function sampleTorch(h: PlayerHabits, on: boolean, dtS: number, t: AiTuning['torch']): void {
  if (dtS <= 0) return;
  const keep = Math.exp(-dtS / t.emaS);
  h.torchOnShare = (on ? 1 : 0) + (h.torchOnShare - (on ? 1 : 0)) * keep;
  h.torchTogglesPerMin *= keep;
}

/**
 * The torch was switched. Each toggle adds 60 / emaS to the decaying rate, so a steady r toggles
 * a minute settles at r.
 */
export function recordToggle(h: PlayerHabits, t: AiTuning['torch']): void {
  h.torchTogglesPerMin += 60 / t.emaS;
}

// --- saving -------------------------------------------------------------------------------------

const Count = z.number().int().nonnegative();
/** Partial: a kind a newer build adds starts at 0 in an older save. */
const HideCountsSchema = z
  .object({ almirah: Count, 'under-charpai': Count, 'water-tank': Count, woodpile: Count })
  .partial();

/** The habits as the AI save slice stores them (`game/save/slices.ts`). */
export const AiHabitsSaveSchema = z.object({
  hidesFooled: HideCountsSchema,
  hidesUsed: HideCountsSchema,
  /** Route cell `ix,iz` → passes (decayed). */
  routes: z.record(z.string().regex(/^-?\d+,-?\d+$/), z.number().finite().nonnegative()),
  torchOnShare: z.number().min(0).max(1),
  torchTogglesPerMin: z.number().finite().nonnegative(),
  /** Hide spot EntityIds that fooled a creature (P13.7; absent in earlier v2 saves). */
  fooledSpots: z.array(z.string()).default([]),
});
export type AiHabitsSave = z.output<typeof AiHabitsSaveSchema>;

/** A new game's habits, as saved. */
export function emptyHabitsSave(): AiHabitsSave {
  return habitsToSave(createPlayerHabits());
}

const r3 = (v: number): number => Math.round(v * 1000) / 1000;

/** Serializable snapshot (for the save slice). */
export function habitsToSave(h: PlayerHabits): AiHabitsSave {
  const routes: Record<string, number> = {};
  for (const [key, n] of h.routes) routes[key] = r3(n);
  return {
    hidesFooled: { ...h.hidesFooled },
    hidesUsed: { ...h.hidesUsed },
    routes,
    torchOnShare: r3(h.torchOnShare),
    torchTogglesPerMin: r3(h.torchTogglesPerMin),
    fooledSpots: [...h.fooledSpots],
  };
}

/** Applies a snapshot onto `h` (in place: the tracker and the creatures hold this object). */
export function habitsFromSave(h: PlayerHabits, s: AiHabitsSave): void {
  for (const kind of HIDE_KINDS) {
    h.hidesFooled[kind] = s.hidesFooled[kind] ?? 0;
    h.hidesUsed[kind] = s.hidesUsed[kind] ?? 0;
  }
  h.routes.clear();
  for (const key of Object.keys(s.routes)) {
    const n = s.routes[key];
    if (n !== undefined && n > 0) h.routes.set(key, n);
  }
  h.torchOnShare = s.torchOnShare;
  h.torchTogglesPerMin = s.torchTogglesPerMin;
  h.fooledSpots.clear();
  for (const id of s.fooledSpots) h.fooledSpots.add(id);
}
