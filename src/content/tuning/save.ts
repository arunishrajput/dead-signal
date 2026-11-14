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
} as const;
