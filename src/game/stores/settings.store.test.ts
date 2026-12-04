import { SETTINGS_TUNING } from '@content/tuning/settings';
import { describe, expect, it } from 'vitest';
import { createSettingsStore, defaultSettings, parseSettings } from './settings.store';

describe('settings store', () => {
  it('starts from the defaults', () => {
    const settings = defaultSettings();
    expect(settings.fovDeg).toBe(SETTINGS_TUNING.fovDeg.default);
    expect(settings.renderer).toBe('auto');
    expect(settings.motionBlur).toBe(false);
    expect(settings.benchmarkTier).toBe(null);
    expect(settings.dynamicResolution).toBe(true);
    expect(settings.subtitles).toEqual({ enabled: true, size: 'medium', background: true });
    expect(createSettingsStore().getState().fovDeg).toBe(75);
    expect(createSettingsStore(null).getState().fovDeg).toBe(75);
  });

  it('applies updates, merging nested groups one level deep', () => {
    const store = createSettingsStore();
    store.getState().update({
      fovDeg: 90,
      renderer: 'webgl',
      volume: { music: 0.25 },
      accessibility: { reduceMotion: true },
    });
    const s = store.getState();
    expect(s.fovDeg).toBe(90);
    expect(s.renderer).toBe('webgl');
    expect(s.volume).toEqual({ ...defaultSettings().volume, music: 0.25 });
    expect(s.accessibility.reduceMotion).toBe(true);
    expect(s.accessibility.photosensitivity).toBe(false);
  });

  it('clamps out-of-range numbers', () => {
    const store = createSettingsStore();
    store.getState().update({ fovDeg: 500, mouseSensitivity: -2 });
    expect(store.getState().fovDeg).toBe(SETTINGS_TUNING.fovDeg.max);
    expect(store.getState().mouseSensitivity).toBe(SETTINGS_TUNING.mouseSensitivity.min);
  });

  it('keeps valid loaded fields and defaults only the corrupt ones', () => {
    const s = createSettingsStore({
      fovDeg: 88,
      renderer: 'vulkan',
      volume: 'loud',
      subtitles: { size: 'huge' },
    }).getState();
    expect(s.fovDeg).toBe(88);
    expect(s.renderer).toBe('auto');
    expect(s.volume).toEqual(defaultSettings().volume);
    expect(s.subtitles).toEqual({ enabled: true, size: 'medium', background: true });
    // Not an object at all: every default.
    expect(parseSettings('{not json').fovDeg).toBe(75);
  });

  it('caps the frame rate at 60 unless asked to match the display (P18.5)', () => {
    expect(defaultSettings().frameRate).toBe('60');
    expect(createSettingsStore({ frameRate: 'display' }).getState().frameRate).toBe('display');
    expect(createSettingsStore({ frameRate: 144 }).getState().frameRate).toBe('60');
  });

  it('defaults to toggle crouch and held sprint', () => {
    expect(defaultSettings().controls).toEqual({ toggleCrouch: true, toggleSprint: false });
    const store = createSettingsStore();
    store.getState().update({ controls: { toggleSprint: true } });
    expect(store.getState().controls).toEqual({ toggleCrouch: true, toggleSprint: true });
  });

  it('merges rebound actions per action and resets one with undefined', () => {
    const store = createSettingsStore();
    expect(store.getState().bindings).toEqual({});
    store.getState().update({ bindings: { jump: ['key:KeyJ'] } });
    store.getState().update({ bindings: { crouch: ['key:KeyZ', 'pad:b'] } });
    expect(store.getState().bindings).toEqual({
      jump: ['key:KeyJ'],
      crouch: ['key:KeyZ', 'pad:b'],
    });
    store.getState().update({ bindings: { jump: undefined } });
    expect(store.getState().bindings).toEqual({ crouch: ['key:KeyZ', 'pad:b'] });
  });

  it('drops only the invalid loaded bindings', () => {
    const store = createSettingsStore({
      bindings: {
        jump: ['key:KeyJ', 'key:KeyJ'],
        crouch: ['ctrl'],
        fly: ['key:KeyF'],
        sprint: 'key:ShiftLeft',
        interact: ['mouse:0', 'mouse:1', 'mouse:2', 'mouse:3', 'mouse:4'],
      },
    });
    // Duplicates collapse; bad codes, unknown actions, non-lists and oversized lists are dropped.
    expect(store.getState().bindings).toEqual({ jump: ['key:KeyJ'] });
    expect(createSettingsStore({ bindings: 'none' }).getState().bindings).toEqual({});
  });

  it('reset() restores the defaults', () => {
    const store = createSettingsStore();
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
