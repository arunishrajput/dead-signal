import type { FlagValue, ObjectiveDef } from '@content/schemas/narrative.schema';
import type { StoryContext } from './conditions';
import { evalCondition, eventMatches } from './conditions';

export type ObjectiveStatus = 'locked' | 'active' | 'done';
/** Objectives that aren't locked (absent: locked). */
export type ObjectiveStates = Readonly<Record<string, 'active' | 'done'>>;
export type ObjectiveChange = { readonly id: string; readonly to: 'active' | 'done' };
/** An event the objectives may be waiting for (`completeOn`). */
export type StoryEvent = {
  readonly type: string;
  readonly payload: Readonly<Record<string, unknown>>;
};

export type ObjectivesResult = {
  readonly states: ObjectiveStates;
  /** In the order they happened (an objective can open and finish in one evaluation). */
  readonly changes: readonly ObjectiveChange[];
  /** Flags the finished objectives set, in order. */
  readonly sets: readonly { readonly flag: string; readonly value: FlagValue }[];
};

/**
 * Evaluates the objectives graph (pure, P15.1) to a fixed point: a locked objective opens when
 * every prerequisite is done and its `activeWhen` holds; an active one finishes when its
 * `completeWhen` holds, or when `event` matches its `completeOn` (only objectives already active
 * before this evaluation hear the event: one event never finishes a chain). A finished
 * objective's flags count at once for the rest of the evaluation. `states` isn't mutated.
 */
export function evaluateObjectives(
  defs: readonly ObjectiveDef[],
  states: ObjectiveStates,
  ctx: Omit<StoryContext, 'objective'>,
  event: StoryEvent | null = null,
): ObjectivesResult {
  const next: Record<string, 'active' | 'done'> = { ...states };
  const changes: ObjectiveChange[] = [];
  const sets: { flag: string; value: FlagValue }[] = [];
  const setNow = new Map<string, FlagValue>();
  const status = (id: string): ObjectiveStatus => next[id] ?? 'locked';
  const story: StoryContext = {
    flag: (key) => (setNow.has(key) ? setNow.get(key) : ctx.flag(key)),
    carried: (id) => ctx.carried(id),
    tales: ctx.tales,
    night: ctx.night,
    minuteOfDay: ctx.minuteOfDay,
    chapter: ctx.chapter,
    objective: status,
  };
  const finish = (def: ObjectiveDef): void => {
    next[def.id] = 'done';
    changes.push({ id: def.id, to: 'done' });
    for (const s of def.sets) {
      setNow.set(s.flag, s.value);
      sets.push({ flag: s.flag, value: s.value });
    }
  };

  // The event first, to the objectives active before it.
  if (event) {
    for (const def of defs) {
      const on = def.completeOn;
      if (status(def.id) !== 'active' || !on || on.event !== event.type) continue;
      if (eventMatches(on.where, event.payload)) finish(def);
    }
  }
  // Then to a fixed point: each pass can only move objectives forward, so it ends.
  for (let pass = 0; pass <= defs.length * 2; pass++) {
    let changed = false;
    for (const def of defs) {
      const st = status(def.id);
      if (st === 'locked') {
        if (!def.requires.every((r) => status(r) === 'done')) continue;
        if (def.activeWhen && !evalCondition(def.activeWhen, story)) continue;
        next[def.id] = 'active';
        changes.push({ id: def.id, to: 'active' });
        changed = true;
      }
      if (
        status(def.id) === 'active' &&
        def.completeWhen &&
        evalCondition(def.completeWhen, story)
      ) {
        finish(def);
        changed = true;
      }
    }
    if (!changed) break;
  }
  return { states: next, changes, sets };
}

/** The objectives whose `completeOn` names this event type (the system only re-evaluates on those). */
export function awaitedEvents(defs: readonly ObjectiveDef[]): ReadonlySet<string> {
  const out = new Set<string>();
  for (const d of defs) if (d.completeOn) out.add(d.completeOn.event);
  return out;
}
