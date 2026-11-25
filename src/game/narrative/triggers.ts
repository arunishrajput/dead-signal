import type { TriggerDef } from '@content/schemas/narrative.schema';
import type { StoryContext } from './conditions';
import { evalCondition, eventMatches, hhmmToMinutes, inTimeWindow } from './conditions';
import type { StoryEvent } from './objectives';
import type { MarkerLookup, PoiPlace } from './places';
import { prefabMarker } from './places';

/** A trigger placed in a level: its area's centre and its look target in world metres. */
export type PlacedTrigger = {
  readonly def: TriggerDef;
  readonly area: { readonly x: number; readonly z: number; readonly r: number } | null;
  readonly target: { readonly x: number; readonly y: number; readonly z: number } | null;
};

/**
 * Places triggers in a level (P15.2): a POI-relative area or look target moves to the POI (a look
 * target's height is above the ground there). A trigger whose POI this level hasn't got is left
 * out (`missing` names it).
 */
export function placeTriggers(
  defs: readonly TriggerDef[],
  pois: readonly PoiPlace[],
  ground: (x: number, z: number) => number,
  markers: MarkerLookup = prefabMarker,
): { readonly placed: readonly PlacedTrigger[]; readonly missing: readonly string[] } {
  const placed: PlacedTrigger[] = [];
  const missing: string[] = [];
  /** The POI's centre plus its marker's offset (x, height, z), or null when either is missing. */
  const origin = (
    poi: string | undefined,
    marker: string | undefined,
  ): readonly [number, number, number, number, number] | null => {
    if (!poi) return [0, 0, 0, 0, 0];
    const p = pois.find((q) => q.id === poi);
    if (!p) return null;
    if (!marker) return [p.position[0], p.position[1], 0, 0, 0];
    const m = markers(p, marker);
    return m ? [p.position[0], p.position[1], m[0], m[1], m[2]] : null;
  };
  for (const def of defs) {
    const w = def.when;
    if (w.kind === 'enter' || w.kind === 'exit') {
      const o = origin(w.area.poi, w.area.marker);
      if (!o) {
        missing.push(def.id);
        continue;
      }
      const x = o[0] + o[2] + w.area.at[0];
      const z = o[1] + o[4] + w.area.at[1];
      placed.push({ def, area: { x, z, r: w.area.radiusM }, target: null });
    } else if (w.kind === 'look-at') {
      const o = origin(w.target.poi, w.target.marker);
      if (!o) {
        missing.push(def.id);
        continue;
      }
      const x = o[0] + o[2] + w.target.at[0];
      const z = o[1] + o[4] + w.target.at[2];
      const y = (w.target.poi ? ground(o[0], o[1]) : 0) + o[3] + w.target.at[1];
      placed.push({ def, area: null, target: { x, y, z } });
    } else {
      placed.push({ def, area: null, target: null });
    }
  }
  return { placed, missing };
}

/** What the triggers remember between ticks; `fired` is saved, the rest starts fresh. */
export type TriggerState = {
  readonly fired: Set<string>;
  /** Was the player inside each area (absent: not yet known)? */
  readonly inside: Map<string, boolean>;
  /** Areas entered whose trigger hasn't fired yet (its conditions may come true while inside). */
  readonly armed: Set<string>;
  /** Did each time window / condition hold at the last tick? */
  readonly held: Map<string, boolean>;
  /** Seconds each look target has been looked at (-1: fired, wait for a look away). */
  readonly lookS: Map<string, number>;
  readonly lastFiredS: Map<string, number>;
  clockS: number;
};

export function createTriggerState(fired: readonly string[] = []): TriggerState {
  return {
    fired: new Set(fired),
    inside: new Map(),
    armed: new Set(),
    held: new Map(),
    lookS: new Map(),
    lastFiredS: new Map(),
    clockS: 0,
  };
}

/** Where the player is and looks (feet, eye height; yaw 0 faces −z, + left; pitch + up). */
export type TriggerView = {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly eyeM: number;
  readonly yawRad: number;
  readonly pitchRad: number;
};

/** Is `target` within `withinDeg` of the view's centre and `maxM` of the eye? */
export function lookingAt(
  view: TriggerView,
  target: { readonly x: number; readonly y: number; readonly z: number },
  withinDeg: number,
  maxM: number,
): boolean {
  const dx = target.x - view.x;
  const dy = target.y - (view.y + view.eyeM);
  const dz = target.z - view.z;
  const d = Math.hypot(dx, dy, dz);
  if (d > maxM) return false;
  if (d < 1e-3) return true;
  const cp = Math.cos(view.pitchRad);
  const fx = -Math.sin(view.yawRad) * cp;
  const fy = Math.sin(view.pitchRad);
  const fz = -Math.cos(view.yawRad) * cp;
  const cos = (fx * dx + fy * dy + fz * dz) / d;
  return cos >= Math.cos((withinDeg * Math.PI) / 180);
}

/** May an edge fire now (once, cooldown, conditions)? Records the fire. */
function admit(t: PlacedTrigger, state: TriggerState, ctx: StoryContext): boolean {
  const { def } = t;
  if (def.once && state.fired.has(def.id)) return false;
  const last = state.lastFiredS.get(def.id);
  if (last !== undefined && state.clockS - last < def.cooldownS) return false;
  if (def.conditions && !evalCondition(def.conditions, ctx)) return false;
  state.lastFiredS.set(def.id, state.clockS);
  if (def.once) state.fired.add(def.id);
  return true;
}

/**
 * One tick of the triggers (pure but for `state`, P15.2): each fires on its edge, entering an
 * area (inside at the first tick counts; an entry stays armed while inside, so conditions that
 * come true later still fire it), leaving one (after being inside), a look held for
 * `holdS` (re-armed by looking away), a time window or a condition becoming true (true at the
 * first tick counts), then only if it may (once, cooldown, its `conditions`). Fired triggers are
 * pushed onto `out` in content order. Event triggers fire through `triggerEvent`.
 */
export function stepTriggers(
  list: readonly PlacedTrigger[],
  state: TriggerState,
  view: TriggerView,
  ctx: StoryContext,
  dtS: number,
  out: PlacedTrigger[],
): void {
  state.clockS += dtS;
  for (const t of list) {
    const w = t.def.when;
    let edge = false;
    if ((w.kind === 'enter' || w.kind === 'exit') && t.area) {
      const inside = Math.hypot(view.x - t.area.x, view.z - t.area.z) <= t.area.r;
      const prev = state.inside.get(t.def.id);
      state.inside.set(t.def.id, inside);
      if (w.kind === 'exit') edge = !inside && prev === true;
      else {
        if (inside && prev !== true) state.armed.add(t.def.id);
        if (!inside) state.armed.delete(t.def.id);
        // Armed while inside: fires the first tick it may.
        if (state.armed.has(t.def.id) && admit(t, state, ctx)) {
          state.armed.delete(t.def.id);
          out.push(t);
        }
        continue;
      }
    } else if (w.kind === 'look-at' && t.target) {
      const prev = state.lookS.get(t.def.id) ?? 0;
      const looking = lookingAt(view, t.target, w.withinDeg, w.maxM);
      if (!looking) state.lookS.set(t.def.id, 0);
      else if (prev >= 0) {
        const now = prev + dtS;
        if (now >= w.holdS) {
          edge = true;
          state.lookS.set(t.def.id, -1);
        } else state.lookS.set(t.def.id, now);
      }
    } else if (w.kind === 'time' || w.kind === 'flag') {
      const holds =
        w.kind === 'time'
          ? inTimeWindow(ctx.minuteOfDay, hhmmToMinutes(w.from), hhmmToMinutes(w.until))
          : evalCondition(w.condition, ctx);
      edge = holds && state.held.get(t.def.id) !== true;
      state.held.set(t.def.id, holds);
    }
    if (edge && admit(t, state, ctx)) out.push(t);
  }
}

/** A story event: the event triggers it matches fire (if they may), pushed onto `out`. */
export function triggerEvent(
  list: readonly PlacedTrigger[],
  state: TriggerState,
  event: StoryEvent,
  ctx: StoryContext,
  out: PlacedTrigger[],
): void {
  for (const t of list) {
    const w = t.def.when;
    if (w.kind !== 'event' || w.match.event !== event.type) continue;
    if (eventMatches(w.match.where, event.payload) && admit(t, state, ctx)) out.push(t);
  }
}
