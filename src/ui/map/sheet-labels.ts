import { en } from '@content/strings/en';
import type { LabelSpot } from './places';
import { DEFAULT_PLACE, SHEET_PLACES } from './places';
import { fill } from './watch-face';

/** The sheet's lettering sizes, sheet units: Bhola's ink, the player's pencil, a gloss under ink. */
export const LABEL_FONT_U = { ink: 30, pencil: 27, gloss: 23, river: 28 } as const;

/** A rectangle on the sheet. */
export type Box = {
  readonly x0: number;
  readonly y0: number;
  readonly x1: number;
  readonly y1: number;
};

/** A line of lettering placed from a point: offset, anchor, the words and their size. */
export type LabelText = {
  readonly dx: number;
  readonly dy: number;
  readonly anchor: LabelSpot['anchor'];
  readonly text: string;
  readonly fontU: number;
};

/** About how wide a hand's letter runs, per UTF-16 unit, as a share of the size (Kalam bold). */
const CHAR_W = 0.52;

/**
 * The room a line of lettering takes round its baseline point (x, y), padded: a generous guess
 * from its length (the sheet is drawn before any text is measured), enough to keep the scatter
 * of trees and hills off the words.
 */
export function textBox(x: number, y: number, label: LabelText, padU = 6): Box {
  const w = label.text.length * label.fontU * CHAR_W;
  const left =
    label.anchor === 'start'
      ? x + label.dx
      : label.anchor === 'end'
        ? x + label.dx - w
        : x + label.dx - w / 2;
  const base = y + label.dy;
  return {
    x0: left - padU,
    x1: left + w + padU,
    y0: base - label.fontU * 0.85 - padU,
    y1: base + label.fontU * 0.3 + padU,
  };
}

/** Every line that can be written at a place: Bhola's ink label and the player's pencil. */
export function placeLabels(id: string): readonly LabelText[] {
  const { label, glyph } = SHEET_PLACES[id] ?? DEFAULT_PLACE;
  const words = en.map.places[id];
  if (!words) return [];
  const { dx, dy, anchor, glossDy } = label;
  if (glyph !== null && words.ink !== undefined) {
    return [
      { dx, dy, anchor, text: words.ink, fontU: LABEL_FONT_U.ink },
      { dx, dy: dy + glossDy, anchor, text: words.pencil, fontU: LABEL_FONT_U.gloss },
    ];
  }
  return [{ dx, dy, anchor, text: words.pencil, fontU: LABEL_FONT_U.pencil }];
}

/** Whether (x, y) falls in any of the boxes. */
export function inBoxes(x: number, y: number, boxes: readonly Box[]): boolean {
  for (const b of boxes) if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1) return true;
  return false;
}

/**
 * The map's label for screen readers: how many of the sheet's places are found, and where the
 * player is if they stand by a known one (`here`), else that they can't tell.
 */
export function mapSummary(
  places: readonly { readonly id: string }[],
  discovered: readonly string[],
  here: string | null,
): string {
  let found = 0;
  for (const p of places) if (discovered.includes(p.id)) found++;
  const where = here
    ? fill(en.map.here, { place: en.map.places[here]?.name ?? here })
    : en.map.lost;
  return fill(en.map.summary, { found, total: places.length, where });
}
