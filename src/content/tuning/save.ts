/** Saving (GDD §7.11, ARCHITECTURE §17): slots, storage keys and the thumbnail. */

/** Three manual slots (a Deep Sthaan shrine's diya) and the autosave (chapters, broadcasts). */
/** Endings reached and New Game+ (P15.9), apart from saves and settings. */
export const PROGRESS_KEY = 'ds:progress';

export const SAVE_SLOTS = ['slot-1', 'slot-2', 'slot-3', 'auto'] as const;
export type SaveSlotId = (typeof SAVE_SLOTS)[number];
export const MANUAL_SLOTS = ['slot-1', 'slot-2', 'slot-3'] as const satisfies readonly SaveSlotId[];
export const AUTOSAVE_SLOT = 'auto' satisfies SaveSlotId;

export function isSaveSlotId(value: unknown): value is SaveSlotId {
  return typeof value === 'string' && (SAVE_SLOTS as readonly string[]).includes(value);
}

export const SAVE_TUNING = {
  /** IndexedDB keys (idb-keyval's default store): `<save><slot>`, `<quarantine><ms>`. */
  keys: { save: 'ds:save:', quarantine: 'ds:quarantine:', settings: 'ds:settings' },
  /** The save file's `format` tag. */
  format: 'dead-signal-save',
  /** The slot list's picture of the moment: a small JPEG of the frame (16:9). */
  thumbnail: { width: 256, height: 144, quality: 0.72 },
  /**
   * An autosave waits `settleMs` after its moment (a chapter's start, a broadcast's end), then
   * until no scene runs, polling every `pollMs`, at most `giveUpMs` (P18.6: one taken as a scene
   * began recorded it running, and a load skipped it; one taken at a broadcast's end missed the
   * name's lost minutes, jumped at the 2.4 s blackout's midpoint).
   */
  autosave: { settleMs: 3000, pollMs: 500, giveUpMs: 120_000 },
} as const;
