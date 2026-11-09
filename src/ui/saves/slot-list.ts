import { en } from '@content/strings/en';
import type { SaveSlotId } from '@content/tuning/save';
import { isSaveSlotId, MANUAL_SLOTS, SAVE_SLOTS } from '@content/tuning/save';
import type { SaveSummary } from '@engine/save/manager';

/**
 * The slot list's rows (P12.5; the shrine's save picker reuses them, P12.4): which slots show,
 * in what order, and what each says. The game writes `meta.chapter` (0 the prologue, n night n),
 * `meta.time` ("HH:MM", game time) and `meta.place` (a place name, maybe ''); older saves may
 * lack any of them, or hold something odd, and still list.
 */

export type SlotMode = 'load' | 'save';

export type SlotRow = {
  readonly slot: SaveSlotId;
  readonly state: 'ok' | 'damaged' | 'empty';
  /** "Slot 2", "Autosave". */
  readonly slotLabel: string;
  /** "Night 2", "Prologue", "Saved game" (no chapter), "Damaged save", "Empty". */
  readonly title: string;
  /** Game time, "HH:MM". */
  readonly time: string | null;
  readonly place: string | null;
  /** When it was saved (ms since the epoch). */
  readonly savedAt: number | null;
  /** A JPEG/PNG/WebP data URL, or null for the placeholder. */
  readonly thumbnail: string | null;
  /** What a damaged slot does when chosen. */
  readonly note: string | null;
};

const S = en.title.slots;
const fill = (template: string, n: number | string): string =>
  template.replace(/\{\w+\}/, String(n));

/** 0 → "Prologue", n → "Night n"; anything else → the generic label. */
export function chapterLabel(chapter: unknown): string {
  const n =
    typeof chapter === 'number'
      ? chapter
      : typeof chapter === 'string' && /^\d{1,3}$/.test(chapter.trim())
        ? Number(chapter.trim())
        : Number.NaN;
  if (!Number.isInteger(n) || n < 0 || n > 999) return S.unknownChapter;
  return n === 0 ? S.prologue : fill(S.night, n);
}

/** Game time as "HH:MM" from "H:MM"/"HH:MM" (or minutes since midnight); null when unreadable. */
export function gameTime(time: unknown): string | null {
  let h: number;
  let m: number;
  if (typeof time === 'number' && Number.isFinite(time) && time >= 0 && time < 24 * 60) {
    h = Math.floor(time / 60);
    m = Math.floor(time % 60);
  } else if (typeof time === 'string') {
    const match = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
    if (!match) return null;
    h = Number(match[1]);
    m = Number(match[2]);
    if (h > 23 || m > 59) return null;
  } else {
    return null;
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

/** A place name, trimmed and kept short; null when there is none. */
export function placeName(place: unknown): string | null {
  if (typeof place !== 'string') return null;
  const name = place.trim();
  if (name === '') return null;
  return name.length > 48 ? `${name.slice(0, 47)}…` : name;
}

const DATA_IMAGE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;

/** Only an inline raster image is shown (the file came from storage: nothing that fetches). */
export function safeThumbnail(thumbnail: unknown): string | null {
  return typeof thumbnail === 'string' && DATA_IMAGE.test(thumbnail) ? thumbnail : null;
}

export function slotLabel(slot: SaveSlotId): string {
  if (slot === 'auto') return S.autosave;
  return fill(S.slot, MANUAL_SLOTS.indexOf(slot) + 1);
}

function rowOf(summary: SaveSummary, slot: SaveSlotId, mode: SlotMode): SlotRow {
  if (summary.status === 'damaged') {
    return {
      slot,
      state: 'damaged',
      slotLabel: slotLabel(slot),
      title: S.damaged,
      time: null,
      place: null,
      savedAt: null,
      thumbnail: null,
      note: mode === 'load' ? S.damagedLoad : S.damagedSave,
    };
  }
  return {
    slot,
    state: 'ok',
    slotLabel: slotLabel(slot),
    title: chapterLabel(summary.meta.chapter),
    time: gameTime(summary.meta.time),
    place: placeName(summary.meta.place),
    savedAt: Number.isFinite(summary.savedAt) ? summary.savedAt : null,
    thumbnail: safeThumbnail(summary.thumbnail),
    note: null,
  };
}

/**
 * The rows to show. Load: every slot with a save (the autosave too), newest first, damaged ones
 * after them in slot order (choosing one lets the load fail and set it aside, which the title
 * reports). Save: the three manual slots in order, empty ones included; never the autosave.
 */
export function slotRows(mode: SlotMode, summaries: readonly SaveSummary[]): SlotRow[] {
  const bySlot = new Map<SaveSlotId, SaveSummary>();
  for (const s of summaries) if (isSaveSlotId(s.slot)) bySlot.set(s.slot, s);
  if (mode === 'save') {
    return MANUAL_SLOTS.map((slot) => {
      const summary = bySlot.get(slot);
      return summary
        ? rowOf(summary, slot, mode)
        : {
            slot,
            state: 'empty',
            slotLabel: slotLabel(slot),
            title: S.empty,
            time: null,
            place: null,
            savedAt: null,
            thumbnail: null,
            note: null,
          };
    });
  }
  const rows = SAVE_SLOTS.flatMap((slot) => {
    const summary = bySlot.get(slot);
    return summary ? [rowOf(summary, slot, mode)] : [];
  });
  const order = (r: SlotRow): number => SAVE_SLOTS.indexOf(r.slot);
  return [
    ...rows.filter((r) => r.state === 'ok').sort((a, b) => (b.savedAt ?? 0) - (a.savedAt ?? 0)),
    ...rows.filter((r) => r.state !== 'ok').sort((a, b) => order(a) - order(b)),
  ];
}

const SAVED_AT = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

/** "Saved 9 Nov 2026, 14:05" in the player's locale. */
export function savedAtLabel(ms: number, format: Intl.DateTimeFormat = SAVED_AT): string {
  return fill(S.savedAt, format.format(new Date(ms)));
}
