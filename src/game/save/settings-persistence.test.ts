import { createMemoryStorage } from '@engine/save/storage';
import type { SaveStorage } from '@engine/save/types';
import { createSettingsStore, defaultSettings } from '@game/stores/settings.store';
import { describe, expect, it } from 'vitest';
import type { KeyValueStorage } from './settings-persistence';
import { LEGACY_SETTINGS_KEY, loadSettings, persistSettings } from './settings-persistence';

const legacy = (json: string | null): KeyValueStorage => ({ getItem: () => json });

describe('settings persistence', () => {
  it('boots with the defaults when nothing was saved', async () => {
    const loaded = await loadSettings(createMemoryStorage(), legacy(null));
    expect(loaded).toEqual({ settings: defaultSettings(), source: 'defaults' });
  });

  it('round-trips changes through their own key, apart from saves', async () => {
    const storage = createMemoryStorage();
    const store = createSettingsStore();
    const { flushed } = persistSettings(store, storage);
    store.getState().update({ fovDeg: 90, volume: { music: 0.25 } });
    await flushed();
    expect([...storage.data.keys()]).toEqual(['ds:settings']);
    const file = storage.data.get('ds:settings') as { v: number; data: Record<string, unknown> };
    expect(file.v).toBe(2);
    // Only data: zod strips the store's actions.
    expect(file.data.update).toBeUndefined();

    const loaded = await loadSettings(storage, legacy(null));
    expect(loaded.source).toBe('saved');
    expect(loaded.settings.fovDeg).toBe(90);
    expect(loaded.settings.volume.music).toBe(0.25);
  });

  it('writes one at a time and ends on the latest state', async () => {
    const storage = createMemoryStorage();
    let writes = 0;
    const counting: SaveStorage = {
      ...storage,
      set: async (key, value) => {
        writes += 1;
        await storage.set(key, value);
      },
    };
    const store = createSettingsStore();
    const { flushed, stop } = persistSettings(store, counting);
    for (let fov = 61; fov <= 80; fov++) store.getState().update({ fovDeg: fov });
    await flushed();
    expect(writes).toBeLessThanOrEqual(2);
    expect((storage.data.get('ds:settings') as { data: { fovDeg: number } }).data.fovDeg).toBe(80);
    stop();
    store.getState().update({ fovDeg: 70 });
    await flushed();
    expect(writes).toBeLessThanOrEqual(2);
  });

  it('migrates the old localStorage file once, keeping it, into the new key', async () => {
    const storage = createMemoryStorage();
    const old = JSON.stringify({ version: 1, settings: { fovDeg: 82, invertY: true } });
    const loaded = await loadSettings(storage, legacy(old));
    expect(loaded.source).toBe('legacy');
    expect(loaded.settings.fovDeg).toBe(82);
    expect(loaded.settings.invertY).toBe(true);
    expect(storage.data.get('ds:settings')).toMatchObject({ v: 2, data: { fovDeg: 82 } });
    // Next boot reads the new key, whatever the old one says.
    const again = await loadSettings(storage, legacy(JSON.stringify({ version: 1, settings: {} })));
    expect(again).toMatchObject({ source: 'saved', settings: { fovDeg: 82 } });
    expect(LEGACY_SETTINGS_KEY).toBe('dead-signal:settings');
  });

  it('defaults a corrupt old file or saved entry, field by field where it can', async () => {
    expect((await loadSettings(createMemoryStorage(), legacy('{not json'))).settings).toEqual(
      defaultSettings(),
    );
    const partial = createMemoryStorage({
      'ds:settings': { v: 2, data: { fovDeg: 95, renderer: 'vulkan' } },
    });
    const loaded = await loadSettings(partial, legacy(null));
    expect(loaded.settings.fovDeg).toBe(95);
    expect(loaded.settings.renderer).toBe('auto');
    const garbage = createMemoryStorage({ 'ds:settings': 'loud' });
    expect(await loadSettings(garbage, legacy(null))).toEqual({
      settings: defaultSettings(),
      source: 'defaults',
    });
  });

  it('survives storage that throws', async () => {
    const throwing: SaveStorage = {
      get: () => Promise.reject(new Error('SecurityError')),
      set: () => Promise.reject(new Error('QuotaExceededError')),
      del: () => Promise.reject(new Error('SecurityError')),
      keys: () => Promise.reject(new Error('SecurityError')),
    };
    const badLegacy: KeyValueStorage = {
      getItem: () => {
        throw new Error('SecurityError');
      },
    };
    const loaded = await loadSettings(throwing, badLegacy);
    expect(loaded.source).toBe('defaults');
    const store = createSettingsStore(loaded.settings);
    const { flushed } = persistSettings(store, throwing);
    store.getState().update({ fovDeg: 80 });
    await flushed();
    expect(store.getState().fovDeg).toBe(80);
  });
});
