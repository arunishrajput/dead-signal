import { SETTINGS_TUNING } from '@content/tuning/settings';
import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from './settings.store';
import { createSettingsStore, defaultSettings, SETTINGS_STORAGE_KEY } from './settings.store';

function memoryStorage(initial: Record<string, string> = {}): KeyValueStorage & {
  readonly data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('settings store', () => {
  it('starts from the defaults with empty storage', () => {
    const settings = defaultSettings();
    expect(settings.fovDeg).toBe(SETTINGS_TUNING.fovDeg.default);
    expect(settings.renderer).toBe('auto');
    expect(settings.motionBlur).toBe(false);
    expect(settings.benchmarkTier).toBe(null);
    expect(settings.dynamicResolution).toBe(true);
    expect(settings.subtitles).toEqual({ enabled: true, size: 'medium', background: true });
    const store = createSettingsStore(memoryStorage());
    expect(store.getState().fovDeg).toBe(75);
  });

  it('round-trips changes through storage', () => {
    const storage = memoryStorage();
    const a = createSettingsStore(storage);
    a.getState().update({
      fovDeg: 90,
      renderer: 'webgl',
      volume: { music: 0.25 },
      accessibility: { reduceMotion: true },
    });
    const b = createSettingsStore(storage);
    const s = b.getState();
    expect(s.fovDeg).toBe(90);
    expect(s.renderer).toBe('webgl');
    expect(s.volume).toEqual({ ...defaultSettings().volume, music: 0.25 });
    expect(s.accessibility.reduceMotion).toBe(true);
    expect(s.accessibility.photosensitivity).toBe(false);
  });

  it('stores only data, in a versioned file', () => {
    const storage = memoryStorage();
    createSettingsStore(storage).getState().update({ invertY: true });
    const file = JSON.parse(storage.data[SETTINGS_STORAGE_KEY] ?? '{}');
    expect(file.version).toBe(1);
    expect(file.settings.invertY).toBe(true);
    expect(file.settings.update).toBeUndefined();
  });

  it('clamps out-of-range numbers', () => {
    const store = createSettingsStore(memoryStorage());
    store.getState().update({ fovDeg: 500, mouseSensitivity: -2 });
    expect(store.getState().fovDeg).toBe(SETTINGS_TUNING.fovDeg.max);
    expect(store.getState().mouseSensitivity).toBe(SETTINGS_TUNING.mouseSensitivity.min);
  });

  it('keeps valid saved fields and defaults only the corrupt ones', () => {
    const saved = {
      version: 1,
      settings: { fovDeg: 88, renderer: 'vulkan', volume: 'loud', subtitles: { size: 'huge' } },
    };
    const store = createSettingsStore(
      memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify(saved) }),
    );
    const s = store.getState();
    expect(s.fovDeg).toBe(88);
    expect(s.renderer).toBe('auto');
    expect(s.volume).toEqual(defaultSettings().volume);
    expect(s.subtitles).toEqual({ enabled: true, size: 'medium', background: true });
  });

  it('falls back to defaults on unparseable storage and survives a throwing storage', () => {
    expect(
      createSettingsStore(memoryStorage({ [SETTINGS_STORAGE_KEY]: '{not json' })).getState().fovDeg,
    ).toBe(75);
    const throwing: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const store = createSettingsStore(throwing);
    store.getState().update({ fovDeg: 80 });
    expect(store.getState().fovDeg).toBe(80);
  });

  it('defaults to toggle crouch and held sprint, and persists the choice', () => {
    expect(defaultSettings().controls).toEqual({ toggleCrouch: true, toggleSprint: false });
    const storage = memoryStorage();
    createSettingsStore(storage)
      .getState()
      .update({ controls: { toggleSprint: true } });
    expect(createSettingsStore(storage).getState().controls).toEqual({
      toggleCrouch: true,
      toggleSprint: true,
    });
  });

  it('persists rebound actions, merging per action, and resets one with undefined', () => {
    const storage = memoryStorage();
    const a = createSettingsStore(storage);
    expect(a.getState().bindings).toEqual({});
    a.getState().update({ bindings: { jump: ['key:KeyJ'] } });
    a.getState().update({ bindings: { crouch: ['key:KeyZ', 'pad:b'] } });
    const b = createSettingsStore(storage);
    expect(b.getState().bindings).toEqual({
      jump: ['key:KeyJ'],
      crouch: ['key:KeyZ', 'pad:b'],
    });
    b.getState().update({ bindings: { jump: undefined } });
    expect(createSettingsStore(storage).getState().bindings).toEqual({
      crouch: ['key:KeyZ', 'pad:b'],
    });
  });

  it('drops only the invalid saved bindings', () => {
    const saved = {
      version: 1,
      settings: {
        bindings: {
          jump: ['key:KeyJ', 'key:KeyJ'],
          crouch: ['ctrl'],
          fly: ['key:KeyF'],
          sprint: 'key:ShiftLeft',
          interact: ['mouse:0', 'mouse:1', 'mouse:2', 'mouse:3', 'mouse:4'],
        },
      },
    };
    const store = createSettingsStore(
      memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify(saved) }),
    );
    // Duplicates collapse; bad codes, unknown actions, non-lists and oversized lists are dropped.
    expect(store.getState().bindings).toEqual({ jump: ['key:KeyJ'] });
    const corrupt = { version: 1, settings: { bindings: 'none' } };
    expect(
      createSettingsStore(
        memoryStorage({ [SETTINGS_STORAGE_KEY]: JSON.stringify(corrupt) }),
      ).getState().bindings,
    ).toEqual({});
  });

  it('reset() restores the defaults', () => {
    const store = createSettingsStore(memoryStorage());
    store.getState().update({ fovDeg: 99, invertY: true });
    store.getState().reset();
    expect(store.getState().fovDeg).toBe(75);
    expect(store.getState().invertY).toBe(false);
  });
});

describe('settings tuning', () => {
  it('keeps every default inside its range', () => {
    const ranges = [
      SETTINGS_TUNING.fovDeg,
      SETTINGS_TUNING.mouseSensitivity,
      SETTINGS_TUNING.volume.master,
      SETTINGS_TUNING.volume.bus,
    ];
    for (const r of ranges) {
      expect(r.min).toBeLessThanOrEqual(r.default);
      expect(r.default).toBeLessThanOrEqual(r.max);
    }
  });
});
