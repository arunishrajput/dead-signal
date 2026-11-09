/**
 * The dial menu's geometry and tuning (P12.5, GDD §11: the title and the pause menu are a radio's
 * dial). Pure, so the menu, the title's radio and the pause menu (P12.7) agree on where each
 * station sits on the scale and how the needle steps between them.
 */

/** How far in from each end of the scale the first and last stations sit (a fraction of it). */
export const DIAL_MARGIN = 0.1;

/** A real dial stops at its ends; `wrap` goes round (for lists that want it). */
export type DialEnds = 'stop' | 'wrap';

/** The tuning knob turns this far per station (degrees): about a sixth of a turn, as on a set. */
export const KNOB_DEG_PER_STATION = 54;

/** Dragging the knob round this far (radians) moves the needle one station. */
export const KNOB_DRAG_RAD_PER_STATION = (40 * Math.PI) / 180;

/** The needle's glide: a base plus a little per station crossed, capped (ms). */
export const GLIDE_MS = { base: 260, perStation: 110, max: 700 } as const;

/** Each station's place along the scale, 0 (left end) … 1 (right end), evenly spread. */
export function stationFractions(count: number, margin = DIAL_MARGIN): readonly number[] {
  if (count <= 0) return [];
  if (count === 1) return [0.5];
  const span = 1 - 2 * margin;
  return Array.from({ length: count }, (_, i) => margin + (span * i) / (count - 1));
}

/** The needle's place on the scale (0 … 1) when tuned to station `index` (clamped to the dial). */
export function needleFraction(index: number, count: number, margin = DIAL_MARGIN): number {
  if (count <= 1) return 0.5;
  const i = Math.min(count - 1, Math.max(0, index));
  return margin + ((1 - 2 * margin) * i) / (count - 1);
}

/** The station `delta` steps from `index`: stops at the ends, or wraps round with `wrap`. */
export function stepStation(index: number, delta: number, count: number, ends: DialEnds): number {
  if (count <= 0) return 0;
  const next = index + delta;
  if (ends === 'wrap') return ((next % count) + count) % count;
  return Math.min(count - 1, Math.max(0, next));
}

/** The station nearest a place on the scale (a click on the dial's marks). */
export function nearestStation(fraction: number, count: number, margin = DIAL_MARGIN): number {
  if (count <= 1) return 0;
  const i = Math.round(((fraction - margin) / (1 - 2 * margin)) * (count - 1));
  return Math.min(count - 1, Math.max(0, i));
}

/** The station to start on: `initial` when there is one by that id, else the first enabled one. */
export function initialStation(
  stations: readonly { readonly id: string; readonly disabled?: boolean | undefined }[],
  initial?: string,
): number {
  const byId = initial === undefined ? -1 : stations.findIndex((s) => s.id === initial);
  if (byId >= 0) return byId;
  const enabled = stations.findIndex((s) => !s.disabled);
  return Math.max(enabled, 0);
}

/** How long the needle glides from one station to another (ms). */
export function glideMs(from: number, to: number): number {
  return Math.min(GLIDE_MS.max, GLIDE_MS.base + GLIDE_MS.perStation * Math.abs(to - from));
}

/** The knob's rotation (degrees) for a station: centred, so the middle station sits upright. */
export function knobDeg(index: number, count: number): number {
  return (index - (count - 1) / 2) * KNOB_DEG_PER_STATION;
}

/** A running remainder: wheel pixels or knob radians not yet worth a whole station. */
export type Accumulator = { value: number };

/** Adds `delta` and takes out the whole steps it now holds (signed); the rest stays. */
export function takeSteps(acc: Accumulator, delta: number, perStep: number): number {
  acc.value += delta;
  const steps = Math.trunc(acc.value / perStep);
  acc.value -= steps * perStep;
  return steps;
}

/** WheelEvent.deltaMode: pixels, lines, pages. A line is ~40 px and a page ~800 in browsers. */
export function wheelPx(delta: number, deltaMode: number): number {
  if (deltaMode === 1) return delta * 40;
  if (deltaMode === 2) return delta * 800;
  return delta;
}

/** The signed shortest turn from angle `from` to angle `to` (radians), in (−π, π]. */
export function angleBetween(from: number, to: number): number {
  let d = (to - from) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  else if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}
