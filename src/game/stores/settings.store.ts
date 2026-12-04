import type { ActionId } from '@content/input/bindings';
import { ACTIONS, MAX_BINDINGS_PER_ACTION } from '@content/input/bindings';
import type { Range } from '@content/tuning/settings';
import { SETTINGS_TUNING } from '@content/tuning/settings';
import { log } from '@engine/core/log';
import type { BindingOverrides, InputCode } from '@engine/input';
import { isInputCode } from '@engine/input';
import { QUALITY_TIERS } from '@engine/render/quality';
import { z } from 'zod';
import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';

// Every field falls back to its default on its own (`.catch`), so a corrupt or outdated saved
// value costs only that setting, never the whole file. `parse({})` therefore yields the defaults.
// Numbers out of range clamp to the nearest bound instead.
const bounded = (r: Range) =>
  z
    .number()
    .catch(r.default)
    .transform((v) => Math.min(r.max, Math.max(r.min, v)));
const flag = (fallback: boolean) => z.boolean().catch(fallback);

const VolumeSchema = z.object({
  master: bounded(SETTINGS_TUNING.volume.master),
  music: bounded(SETTINGS_TUNING.volume.bus),
  sfx: bounded(SETTINGS_TUNING.volume.bus),
  ambience: bounded(SETTINGS_TUNING.volume.bus),
  voice: bounded(SETTINGS_TUNING.volume.bus),
});

const SubtitlesSchema = z.object({
  // GDD §11: on by default, sized and backed for readability.
  enabled: flag(true),
  size: z.enum(['small', 'medium', 'large']).catch('medium'),
  background: flag(true),
});

const AccessibilitySchema = z.object({
  /** No head-bob, reduced shake (GDD §11). */
  reduceMotion: flag(false),
  /** Lightning and strobes softened (GDD §11). */
  photosensitivity: flag(false),
  mouseSmoothing: flag(false),
  /** UI glyphs that never rely on red against green (GDD §11; the prompt and the hold ring). */
  colorBlindGlyphs: flag(false),
  /** "Gentle" difficulty (GDD §11): slower chases, more supplies (P13–P14 read it). */
  gentle: flag(false),
});

const ControlsSchema = z.object({
  /** GDD §11 hold/toggle: crouch toggles by default, so long crouched walks don't need a held key. */
  toggleCrouch: flag(true),
  toggleSprint: flag(false),
});

const nested = <T extends z.ZodObject>(schema: T) => schema.catch(() => schema.parse({}));

/**
 * Rebound actions only (the defaults live in `content/input/bindings.ts`). Each entry is checked on
 * its own: an unknown action, a malformed code or an oversized list drops just that entry, which
 * puts the action back on its default. Setting an action to `undefined` resets it the same way.
 */
const BindingsSchema = z
  .record(z.string(), z.unknown())
  .catch({})
  .transform((raw): BindingOverrides<ActionId> => {
    const out: Partial<Record<ActionId, readonly InputCode[]>> = {};
    for (const action of ACTIONS) {
      const codes = raw[action];
      if (
        Array.isArray(codes) &&
        codes.length <= MAX_BINDINGS_PER_ACTION &&
        codes.every((code) => isInputCode(code))
      ) {
        out[action] = [...new Set<InputCode>(codes)];
      }
    }
    return out;
  });

export const SettingsSchema = z.object({
  renderer: z.enum(['auto', 'webgpu', 'webgl']).catch('auto'),
  quality: z.enum(['auto', ...QUALITY_TIERS]).catch('auto'),
  /** Camera motion blur (P8.1b): Ultra only, off by default, and never with Reduce Motion. */
  motionBlur: flag(false),
  /**
   * The first-run benchmark's tier (P8.4): what `auto` resolves to once it has run (null: not
   * yet; the hardware guess meanwhile). Clearing it runs the benchmark again.
   */
  benchmarkTier: z.enum(QUALITY_TIERS).nullable().catch(null),
  /** Dynamic resolution (P8.4): trims the render scale to hold 60 fps. */
  dynamicResolution: flag(true),
  /**
   * The frame rate (P18.5): `60` caps it there (a 120 Hz display otherwise draws twice the work
   * the game is budgeted for, and a GPU that holds 60 but not 120 judders between the two);
   * `display` follows the display's refresh.
   */
  frameRate: z.enum(['60', 'display']).catch('60'),
  fovDeg: bounded(SETTINGS_TUNING.fovDeg),
  mouseSensitivity: bounded(SETTINGS_TUNING.mouseSensitivity),
  invertY: flag(false),
  /**
   * Raw mouse input (pointer lock's `unadjustedMovement`: no OS acceleration). Off by default:
   * it feels very different on a Mac trackpad (P2.1). Takes effect at the next pointer lock.
   */
  rawMouse: flag(false),
  /** The UI's language (a stub until translations: labels are bilingual where GDD §11 asks). */
  language: z.enum(['en', 'hi']).catch('en'),
  /** The interaction prompt near the reticle (GDD §11: an option hides prompts entirely). */
  prompts: flag(true),
  volume: nested(VolumeSchema),
  subtitles: nested(SubtitlesSchema),
  accessibility: nested(AccessibilitySchema),
  controls: nested(ControlsSchema),
  bindings: BindingsSchema,
});

export type Settings = z.output<typeof SettingsSchema>;

/** A partial update; nested groups (volume, subtitles, accessibility, controls, bindings) merge one level deep. */
export type SettingsPatch = {
  readonly [K in keyof Settings]?: Settings[K] extends object ? Partial<Settings[K]> : Settings[K];
};

export type SettingsState = Settings & {
  update(patch: SettingsPatch): void;
  reset(): void;
};

export type SettingsStore = StoreApi<SettingsState>;

const settingsLog = log.logger('settings');

export function defaultSettings(): Settings {
  return SettingsSchema.parse({});
}

/** Lenient: each field of `raw` that doesn't validate falls back to its default (null: all). */
export function parseSettings(raw: unknown): Settings {
  const parsed = SettingsSchema.safeParse(raw ?? {});
  if (parsed.success) return parsed.data;
  settingsLog.warn('settings unreadable; using defaults');
  return defaultSettings();
}

/**
 * The live settings, from `initial` (loaded at boot; see `game/save/settings-persistence.ts`,
 * which also writes every change to their own key, apart from saves: PRD §6.4).
 */
export function createSettingsStore(initial: unknown = {}): SettingsStore {
  return createStore<SettingsState>()((set, get) => ({
    ...parseSettings(initial),
    update: (patch) => {
      const current = get();
      const merged: Record<string, unknown> = { ...current };
      for (const [key, value] of Object.entries(patch)) {
        const prev = merged[key];
        merged[key] =
          typeof value === 'object' && typeof prev === 'object' ? { ...prev, ...value } : value;
      }
      set(SettingsSchema.parse(merged));
    },
    reset: () => set(defaultSettings()),
  }));
}
