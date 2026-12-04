import type { Range } from '@content/tuning/settings';
import type { Settings } from '@game/stores/settings.store';

export { fill } from '@ui/jhola/jhola-model';

/**
 * A literal list that names every member of `T` exactly (a missing member fails the typecheck),
 * so the menu's options can't drift from the settings schema's enums.
 */
export const allOf =
  <T extends string>() =>
  <const L extends readonly T[]>(
    list: L & ([Exclude<T, L[number]>] extends [never] ? unknown : never),
  ): L =>
    list;

/** The menu's sections, in the side index's order. */
export const SECTIONS = ['graphics', 'audio', 'controls', 'accessibility', 'language'] as const;
export type SectionId = (typeof SECTIONS)[number];

export const QUALITY_OPTIONS = allOf<Settings['quality']>()([
  'auto',
  'low',
  'medium',
  'high',
  'ultra',
]);
export const RENDERER_OPTIONS = allOf<Settings['renderer']>()(['auto', 'webgpu', 'webgl']);
export const FRAME_RATE_OPTIONS = allOf<Settings['frameRate']>()(['60', 'display']);
export const SUBTITLE_SIZES = allOf<Settings['subtitles']['size']>()(['small', 'medium', 'large']);
export const LANGUAGES = allOf<Settings['language']>()(['en', 'hi']);
export const VOLUMES = allOf<keyof Settings['volume']>()([
  'master',
  'music',
  'sfx',
  'ambience',
  'voice',
]);

/** The section `step` places away from `current`, wrapping round (LB/RB, the pad's shoulders). */
export function stepSection(current: SectionId, step: number): SectionId {
  const i = SECTIONS.indexOf(current);
  const n = SECTIONS.length;
  return SECTIONS[(((i + step) % n) + n) % n] ?? current;
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** A bus gain (0–1) as the slider's whole percent. */
export function gainToPercent(gain: number): number {
  return Math.round(clamp(gain, 0, 1) * 100);
}

/** The slider's percent (0–100) as a bus gain. */
export function percentToGain(percent: number): number {
  return clamp(Math.round(percent), 0, 100) / 100;
}

/** The sensitivity slider's positions: logarithmic, so the low end gets as much travel as the high. */
export const SENSITIVITY_STEPS = 100;

/** A sensitivity multiplier as a slider position (0 … `SENSITIVITY_STEPS`). */
export function sensitivityToPosition(value: number, range: Range): number {
  const v = clamp(value, range.min, range.max);
  return Math.round(
    (Math.log(v / range.min) / Math.log(range.max / range.min)) * SENSITIVITY_STEPS,
  );
}

/**
 * A slider position as the sensitivity multiplier, rounded to thousandths (fine enough that every
 * position keeps its own value at the low end, where a step is under a hundredth).
 */
export function positionToSensitivity(position: number, range: Range): number {
  const t = clamp(position, 0, SENSITIVITY_STEPS) / SENSITIVITY_STEPS;
  const v = range.min * (range.max / range.min) ** t;
  return clamp(Math.round(v * 1000) / 1000, range.min, range.max);
}

/** A slider's fill, as the CSS percentage its track paints up to. */
export function fillPercent(value: number, min: number, max: number): string {
  if (max <= min) return '0%';
  return `${((clamp(value, min, max) - min) / (max - min)) * 100}%`;
}
