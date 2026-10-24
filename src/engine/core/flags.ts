import type { QualityTier } from '@engine/render/quality';
import { QUALITY_TIERS } from '@engine/render/quality';
import { z } from 'zod';

/**
 * URL flags (CLAUDE.md, ARCHITECTURE §19). Game-specific ids (`level`, `spawn`, `weather`) are
 * plain strings here; the game validates them against its content.
 */
export type Flags = {
  readonly debug: boolean;
  readonly renderer: 'webgpu' | 'webgl' | undefined;
  readonly quality: QualityTier | undefined;
  readonly level: string | undefined;
  readonly spawn: string | undefined;
  /** In-game clock as `HH:MM` (24 h). */
  readonly time: string | undefined;
  readonly weather: string | undefined;
  readonly seed: number | undefined;
  readonly nocreatures: boolean;
  readonly skipintro: boolean;
};

type BooleanFlag = 'debug' | 'nocreatures' | 'skipintro';
type ValueFlag = Exclude<keyof Flags, BooleanFlag>;

const id = z.string().regex(/^[a-z0-9][a-z0-9:._-]*$/, 'lowercase id');

// Annotated (not `satisfies`) so `VALUE_SCHEMAS[key]` stays tied to `Flags[K]` for a generic key.
const VALUE_SCHEMAS: { readonly [K in ValueFlag]: z.ZodType<NonNullable<Flags[K]>> } = {
  renderer: z.enum(['webgpu', 'webgl']),
  quality: z.enum(QUALITY_TIERS),
  level: id,
  spawn: id,
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'HH:MM, 24 h'),
  weather: id,
  seed: z.coerce.number().int().min(0).max(0xffff_ffff),
};

export type ParsedFlags = {
  readonly flags: Flags;
  /** One message per flag that was present but invalid (and therefore ignored). */
  readonly warnings: readonly string[];
};

/** Parses `location.search`. Invalid values are dropped with a warning, never thrown. */
export function parseFlags(search: string): ParsedFlags {
  const params = new URLSearchParams(search);
  const warnings: string[] = [];

  // A boolean flag is on when present, unless its value is `0` or `false` (`?debug=0`).
  const on = (key: BooleanFlag): boolean => {
    const raw = params.get(key);
    return raw !== null && raw !== '0' && raw !== 'false';
  };
  const value = <K extends ValueFlag>(key: K): Flags[K] | undefined => {
    const raw = params.get(key);
    if (raw === null) return undefined;
    const result = VALUE_SCHEMAS[key].safeParse(raw);
    if (result.success) return result.data;
    warnings.push(`?${key}=${raw} ignored: ${result.error.issues[0]?.message ?? 'invalid'}`);
    return undefined;
  };

  const flags: Flags = {
    debug: on('debug'),
    renderer: value('renderer'),
    quality: value('quality'),
    level: value('level'),
    spawn: value('spawn'),
    time: value('time'),
    weather: value('weather'),
    seed: value('seed'),
    nocreatures: on('nocreatures'),
    skipintro: on('skipintro'),
  };
  return { flags, warnings };
}
