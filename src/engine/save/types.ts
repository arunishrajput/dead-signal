import type { z } from 'zod';

/**
 * One persistent part of the game state (ARCHITECTURE §17). The SaveManager gathers every
 * registered slice into a save file, and on load migrates and validates each slice before calling
 * `deserialize`. Slices exist before the manager does: systems implement them as they are built.
 */
export interface SaveSlice<T> {
  /** Unique: 'player', 'inventory', 'world', 'clock', 'narrative', 'ai'. */
  readonly key: string;
  /** Bump on any change of shape, and add a migration from the previous version. */
  readonly version: number;
  readonly schema: z.ZodType<T>;
  /** A snapshot of the current state (plain JSON data). */
  serialize(): T;
  /** Applies a validated snapshot. */
  deserialize(data: T): void;
  /** `migrations[n]` turns version n data into version n + 1. */
  readonly migrations?: Readonly<Record<number, (old: unknown) => unknown>>;
}

/** What a save file shows without loading it (the slot list): plain values the game chooses. */
export type SaveMeta = Readonly<Record<string, string | number | boolean>>;

/** A save as stored (ARCHITECTURE §17): an envelope around each slice's versioned data. */
export type SaveFile = {
  readonly format: string;
  /** The build that wrote it (`__APP_VERSION__`). */
  readonly gameVersion: string;
  /** Epoch milliseconds. */
  readonly savedAt: number;
  readonly slot: string;
  /** A small picture of the moment, as a data URL. */
  readonly thumbnail?: string | undefined;
  readonly meta: SaveMeta;
  readonly slices: Readonly<Record<string, { readonly v: number; readonly data: unknown }>>;
};

/**
 * Where saves live: a key-value store of structured-clonable values (IndexedDB in the browser,
 * memory in tests). Implementations may reject; the manager catches and reports.
 */
export type SaveStorage = {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  del(key: string): Promise<void>;
  keys(): Promise<readonly string[]>;
};
