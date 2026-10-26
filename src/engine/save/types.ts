import type { z } from 'zod';

/**
 * One persistent part of the game state (ARCHITECTURE §17). The SaveManager (P12) gathers every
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
