import type { ChapterId, Condition, FlagValue } from '@content/schemas/narrative.schema';

/** What a condition reads (P15.1): the story's state now. */
export type StoryContext = {
  flag(key: string): FlagValue | undefined;
  /** The player carries the item (a slot, the hands or the pouch). */
  carried(itemId: string): boolean;
  readonly tales: number;
  readonly night: number;
  /** Minutes after midnight, 0–1439. */
  readonly minuteOfDay: number;
  readonly chapter: ChapterId;
  objective(id: string): 'locked' | 'active' | 'done';
};

/** `HH:MM` → minutes after midnight. */
export function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

/** Is `minute` inside [from, until), a window that may wrap past midnight? */
export function inTimeWindow(minute: number, from: number, until: number): boolean {
  return from <= until ? minute >= from && minute < until : minute >= from || minute < until;
}

/**
 * Evaluates a condition (pure, P15.1): a flag is truthy (or equals `is`), an item is carried, at
 * least `min` tales, the night in [min, max], the time of day in a window, an objective active or
 * done, the chapter; all / any / not combine them.
 */
export function evalCondition(c: Condition, ctx: StoryContext): boolean {
  if ('all' in c) return c.all.every((x) => evalCondition(x, ctx));
  if ('any' in c) return c.any.some((x) => evalCondition(x, ctx));
  if ('not' in c) return !evalCondition(c.not, ctx);
  if ('flag' in c) {
    const v = ctx.flag(c.flag);
    return c.is === undefined ? Boolean(v) : v === c.is;
  }
  if ('item' in c) return ctx.carried(c.item);
  if ('tales' in c) return ctx.tales >= c.tales.min;
  if ('night' in c) {
    const { min, max } = c.night;
    return (min === undefined || ctx.night >= min) && (max === undefined || ctx.night <= max);
  }
  if ('time' in c) {
    return inTimeWindow(ctx.minuteOfDay, hhmmToMinutes(c.time.from), hhmmToMinutes(c.time.until));
  }
  if ('objective' in c) return ctx.objective(c.objective) === c.is;
  return ctx.chapter === c.chapter;
}

/** Every flag a condition names (content tests check them against the flag table). */
export function conditionFlags(c: Condition, out: string[] = []): string[] {
  if ('all' in c) for (const x of c.all) conditionFlags(x, out);
  else if ('any' in c) for (const x of c.any) conditionFlags(x, out);
  else if ('not' in c) conditionFlags(c.not, out);
  else if ('flag' in c) out.push(c.flag);
  return out;
}

/** Does an event's payload match `where` (shallow, exact)? */
export function eventMatches(
  where: Readonly<Record<string, FlagValue>>,
  payload: Readonly<Record<string, unknown>>,
): boolean {
  for (const key of Object.keys(where)) if (payload[key] !== where[key]) return false;
  return true;
}
