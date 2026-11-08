/** Minutes in a day. */
const DAY_MIN = 24 * 60;

/** `minuteOfDay` as the 24-hour `HH:MM` the watch's label reads. */
export function formatHhmm(minuteOfDay: number): string {
  const m = ((Math.floor(minuteOfDay) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  const hh = Math.floor(m / 60);
  const mm = m % 60;
  return `${hh < 10 ? '0' : ''}${hh}:${mm < 10 ? '0' : ''}${mm}`;
}

/**
 * How far the hands move from `prev` to `next` (minutes of the day): forward round the dial the
 * short way, so 23:59 → 00:00 is one minute on, not a day back; a jump of more than half a day
 * (a debug clock set back) turns them back instead.
 */
export function minuteStep(prev: number, next: number): number {
  const d = (((next - prev) % DAY_MIN) + DAY_MIN) % DAY_MIN;
  return d > DAY_MIN / 2 ? d - DAY_MIN : d;
}

/**
 * The hands' angles in degrees, clockwise from 12, for `turns` minutes run since some midnight
 * (unbounded, so a CSS transition always turns them forward): the hour hand half a degree a
 * minute, the minute hand six.
 */
export function handAngles(turns: number): {
  readonly hourDeg: number;
  readonly minuteDeg: number;
} {
  return { hourDeg: turns * 0.5, minuteDeg: turns * 6 };
}

/** Fills `{key}` placeholders in a strings-table template. */
export function fill(template: string, values: Readonly<Record<string, string | number>>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(values[k] ?? ''));
}
