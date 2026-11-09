import { SAVE_TUNING } from '@content/tuning/save';
import { log } from '@engine/core/log';
import { prepareSlice } from '@engine/save/manager';
import type { SaveSlice, SaveStorage } from '@engine/save/types';
import type { Settings, SettingsStore } from '@game/stores/settings.store';
import { defaultSettings, SettingsSchema } from '@game/stores/settings.store';

/**
 * The settings on disk (PRD §6.4: apart from saves), as a versioned slice under their own
 * IndexedDB key `ds:settings`: `{ v, data }`. v1 was the localStorage file before P12
 * (`dead-signal:settings` = JSON `{ version: 1, settings }`); it's read once if there's nothing
 * newer, migrated and written to the new key (the old key is left as it was).
 */

export const LEGACY_SETTINGS_KEY = 'dead-signal:settings';

/** The part of `Storage` the legacy read needs; injectable for tests. */
export type KeyValueStorage = Pick<Storage, 'getItem'>;

/** `localStorage`, or null where accessing it throws (some privacy modes) or it doesn't exist. */
export function browserStorage(): KeyValueStorage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Validation and migrations only: the store applies what loads. */
export const SETTINGS_SLICE: SaveSlice<Settings> = {
  key: 'settings',
  version: 2,
  schema: SettingsSchema,
  serialize: defaultSettings,
  deserialize: () => {},
  migrations: {
    1: (old) => (typeof old === 'object' && old !== null && 'settings' in old ? old.settings : {}),
  },
};

const settingsLog = log.logger('settings');
const KEY = SAVE_TUNING.keys.settings;

const isEntry = (raw: unknown): raw is { v: number; data: unknown } =>
  typeof raw === 'object' &&
  raw !== null &&
  'v' in raw &&
  typeof raw.v === 'number' &&
  Number.isInteger(raw.v) &&
  raw.v >= 0 &&
  'data' in raw;

export type LoadedSettings = {
  readonly settings: Settings;
  readonly source: 'saved' | 'legacy' | 'defaults';
};

/** The settings to boot with. Never throws: anything unreadable gives the defaults. */
export async function loadSettings(
  storage: SaveStorage,
  legacy: KeyValueStorage | null,
): Promise<LoadedSettings> {
  let raw: unknown;
  try {
    raw = await storage.get(KEY);
  } catch (error) {
    settingsLog.warn('settings storage unavailable; using defaults', error);
  }
  if (raw !== undefined) {
    const prepared = isEntry(raw) ? prepareSlice(SETTINGS_SLICE, raw) : null;
    if (prepared?.ok) return { settings: prepared.data, source: 'saved' };
    settingsLog.warn(`saved settings unreadable; using defaults`);
    return { settings: defaultSettings(), source: 'defaults' };
  }
  let json: string | null = null;
  try {
    json = legacy?.getItem(LEGACY_SETTINGS_KEY) ?? null;
  } catch (error) {
    settingsLog.warn('could not read the old settings', error);
  }
  if (json !== null) {
    let file: unknown;
    try {
      file = JSON.parse(json);
    } catch {
      file = {};
    }
    const prepared = prepareSlice(SETTINGS_SLICE, { v: 1, data: file });
    const settings = prepared.ok ? prepared.data : defaultSettings();
    await write(storage, settings);
    settingsLog.info('settings moved from localStorage to their own key');
    return { settings, source: 'legacy' };
  }
  return { settings: defaultSettings(), source: 'defaults' };
}

async function write(storage: SaveStorage, settings: Settings): Promise<void> {
  try {
    await storage.set(KEY, { v: SETTINGS_SLICE.version, data: settings });
  } catch (error) {
    // Quota exceeded or storage disabled: the settings still apply for this session.
    settingsLog.warn('could not save settings', error);
  }
}

/**
 * Writes every change of `store` to storage: one write at a time, the latest state after it (a
 * slider's drag costs a few writes, never a queue). Returns the unsubscriber and a `flushed`
 * promise for tests.
 */
export function persistSettings(
  store: SettingsStore,
  storage: SaveStorage,
): { readonly stop: () => void; readonly flushed: () => Promise<void> } {
  let writing: Promise<void> | null = null;
  let dirty = false;
  const pump = (): Promise<void> => {
    dirty = false;
    // Zod strips the action functions, leaving only the settings.
    return write(storage, SettingsSchema.parse(store.getState())).then(() => {
      writing = dirty ? pump() : null;
      return writing ?? undefined;
    });
  };
  const stop = store.subscribe(() => {
    if (writing) dirty = true;
    else writing = pump();
  });
  return {
    stop,
    flushed: async () => {
      while (writing) await writing;
    },
  };
}
