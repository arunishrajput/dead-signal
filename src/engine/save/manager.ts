import { log } from '@engine/core/log';
import { z } from 'zod';
import type { SaveFile, SaveMeta, SaveSlice, SaveStorage } from './types';

/**
 * The SaveManager (ARCHITECTURE §17): registered slices in, versioned save files out, and back.
 * Saves never corrupt silently (PRD §6.4): a file is written only when every slice serialized and
 * passed its own schema; on load every slice is migrated and validated before any is applied; a
 * file that can't be read is quarantined (moved to its own key, never deleted).
 */

export type SliceFailure = { readonly key: string; readonly reason: string };

/** A slot as the slot list shows it. */
export type SaveSummary =
  | {
      readonly slot: string;
      readonly status: 'ok';
      readonly savedAt: number;
      readonly gameVersion: string;
      readonly meta: SaveMeta;
      readonly thumbnail?: string | undefined;
    }
  | { readonly slot: string; readonly status: 'damaged'; readonly reason: string };

export type SaveResult =
  | { readonly ok: true; readonly file: SaveFile }
  | { readonly ok: false; readonly error: string };

export type ReadResult =
  | { readonly kind: 'empty' }
  | { readonly kind: 'file'; readonly file: SaveFile }
  /** Not a save file this game can read; moved to `quarantined`. */
  | { readonly kind: 'damaged'; readonly reason: string; readonly quarantined: string | null };

export type ApplyResult =
  /**
   * Applied. `skipped`: optional slices that failed and kept their fresh state (a copy of the file
   * went to `quarantined`); `missing`: registered slices the file doesn't have (fresh state too).
   */
  | {
      readonly kind: 'loaded';
      readonly file: SaveFile;
      readonly skipped: readonly SliceFailure[];
      readonly missing: readonly string[];
      readonly quarantined: string | null;
    }
  /** A required slice failed: nothing was applied and the file was moved to `quarantined`. */
  | {
      readonly kind: 'failed';
      readonly failures: readonly SliceFailure[];
      readonly quarantined: string | null;
    };

export type LoadResult = { readonly kind: 'empty' } | ReadResult | ApplyResult;

export type RegisterOptions = {
  /** A failing required slice fails the whole load (the player, the clock). Default false. */
  readonly required?: boolean;
  /** Slices deserialize in ascending order, then registration order (e.g. clock before weather). */
  readonly order?: number;
};

export type SaveManagerOptions = {
  readonly storage: SaveStorage;
  /** The file's `format` tag; anything else is not one of this game's saves. */
  readonly format: string;
  readonly gameVersion: string;
  /** Key prefixes: a slot's file at `save + slot`, quarantined files at `quarantine + ms-slot`. */
  readonly keys: { readonly save: string; readonly quarantine: string };
  readonly now?: () => number;
};

export type SaveManager = {
  register<T>(slice: SaveSlice<T>, options?: RegisterOptions): () => void;
  /** Keys of the registered slices, in deserialize order. */
  slices(): readonly string[];
  /** Serializes every slice into a file (nothing written). Throws if a slice fails. */
  capture(slot: string, extra?: { meta?: SaveMeta; thumbnail?: string | undefined }): SaveFile;
  save(
    slot: string,
    extra?: { meta?: SaveMeta; thumbnail?: string | undefined },
  ): Promise<SaveResult>;
  read(slot: string): Promise<ReadResult>;
  /** Migrates and validates every slice, then deserializes them (all or, for optional ones, most). */
  apply(file: SaveFile): ApplyResult;
  /** `read` then `apply`. */
  load(slot: string): Promise<LoadResult>;
  list(): Promise<readonly SaveSummary[]>;
  /** Resolves when pending quarantine writes have settled (tests). */
  idle(): Promise<void>;
};

type Entry = {
  readonly slice: SaveSlice<unknown>;
  readonly required: boolean;
  readonly order: number;
  readonly seq: number;
};

const saveLog = log.logger('save');

/** The first few zod issues, as one line. */
function zodIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 3)
    .map((issue) => `${issue.path.join('.') || '(root)'}: ${issue.message}`)
    .join('; ');
}

const message = (error: unknown): string =>
  error instanceof Error ? error.message : String(error);

/**
 * Migrates `entry` up to the slice's version and validates it. Returns the data or why not.
 */
export function prepareSlice<T>(
  slice: SaveSlice<T>,
  entry: { readonly v: number; readonly data: unknown },
): { ok: true; data: T } | { ok: false; reason: string } {
  if (entry.v > slice.version) {
    return { ok: false, reason: `saved as v${entry.v}, newer than this game's v${slice.version}` };
  }
  let data = entry.data;
  for (let v = entry.v; v < slice.version; v++) {
    const migrate = slice.migrations?.[v];
    if (!migrate) return { ok: false, reason: `no migration from v${v}` };
    try {
      data = migrate(data);
    } catch (error) {
      return { ok: false, reason: `migration from v${v} failed: ${message(error)}` };
    }
  }
  const parsed = slice.schema.safeParse(data);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, reason: zodIssues(parsed.error) };
}

export function createSaveManager(options: SaveManagerOptions): SaveManager {
  const { storage, format, gameVersion, keys } = options;
  const now = options.now ?? Date.now;
  const entries = new Map<string, Entry>();
  let seq = 0;
  const pending = new Set<Promise<void>>();

  const FileSchema = z.object({
    format: z.literal(format),
    gameVersion: z.string(),
    savedAt: z.number().finite(),
    slot: z.string(),
    thumbnail: z.string().optional(),
    meta: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])),
    slices: z.record(
      z.string(),
      z.object({ v: z.number().int().nonnegative(), data: z.unknown() }),
    ),
  });

  const ordered = (): Entry[] =>
    [...entries.values()].sort((a, b) => a.order - b.order || a.seq - b.seq);

  const track = (work: Promise<void>): void => {
    pending.add(work);
    void work.finally(() => pending.delete(work));
  };

  /** Copies `raw` to a quarantine key; with `move`, also clears the slot. Never throws. */
  const quarantine = (slot: string, raw: unknown, reason: string, move: boolean): string => {
    const key = `${keys.quarantine}${now()}-${slot}`;
    saveLog.warn(`slot ${slot} quarantined to ${key}: ${reason}`);
    track(
      (async () => {
        try {
          await storage.set(key, { reason, slot, quarantinedAt: now(), file: raw });
          if (move) await storage.del(keys.save + slot);
        } catch (error) {
          saveLog.error(`could not quarantine slot ${slot}`, error);
        }
      })(),
    );
    return key;
  };

  const capture: SaveManager['capture'] = (slot, extra = {}) => {
    const slices: Record<string, { v: number; data: unknown }> = {};
    for (const { slice } of ordered()) {
      const data = slice.serialize();
      // A slice whose own snapshot doesn't validate is a bug: refuse to write it.
      const parsed = slice.schema.safeParse(data);
      if (!parsed.success) throw new Error(`slice ${slice.key}: ${zodIssues(parsed.error)}`);
      slices[slice.key] = { v: slice.version, data };
    }
    return {
      format,
      gameVersion,
      savedAt: now(),
      slot,
      ...(extra.thumbnail ? { thumbnail: extra.thumbnail } : {}),
      meta: extra.meta ?? {},
      slices,
    };
  };

  const read: SaveManager['read'] = async (slot) => {
    let raw: unknown;
    try {
      raw = await storage.get(keys.save + slot);
    } catch (error) {
      return { kind: 'damaged', reason: `unreadable: ${message(error)}`, quarantined: null };
    }
    if (raw === undefined) return { kind: 'empty' };
    const parsed = FileSchema.safeParse(raw);
    if (!parsed.success) {
      const reason = zodIssues(parsed.error);
      return { kind: 'damaged', reason, quarantined: quarantine(slot, raw, reason, true) };
    }
    return { kind: 'file', file: parsed.data };
  };

  const apply: SaveManager['apply'] = (file) => {
    const ready: [Entry, unknown][] = [];
    const failures: SliceFailure[] = [];
    const missing: string[] = [];
    for (const entry of ordered()) {
      const key = entry.slice.key;
      const stored = file.slices[key];
      if (!stored) {
        missing.push(key);
        continue;
      }
      const prepared = prepareSlice(entry.slice, stored);
      if (prepared.ok) ready.push([entry, prepared.data]);
      else failures.push({ key, reason: prepared.reason });
    }
    const required = failures.filter((f) => entries.get(f.key)?.required);
    if (required.length > 0) {
      const reason = required.map((f) => `${f.key}: ${f.reason}`).join('; ');
      return { kind: 'failed', failures, quarantined: quarantine(file.slot, file, reason, true) };
    }
    const skipped = [...failures];
    for (const [entry, data] of ready) {
      try {
        entry.slice.deserialize(data);
      } catch (error) {
        saveLog.error(`slice ${entry.slice.key} failed to apply`, error);
        skipped.push({ key: entry.slice.key, reason: `apply failed: ${message(error)}` });
      }
    }
    const quarantined =
      skipped.length > 0
        ? quarantine(file.slot, file, skipped.map((f) => `${f.key}: ${f.reason}`).join('; '), false)
        : null;
    if (missing.length > 0) saveLog.info(`slot ${file.slot} has no ${missing.join(', ')}`);
    return { kind: 'loaded', file, skipped, missing, quarantined };
  };

  return {
    register(slice, opts = {}) {
      if (entries.has(slice.key)) throw new Error(`save slice '${slice.key}' already registered`);
      const entry: Entry = {
        slice: slice as SaveSlice<unknown>,
        required: opts.required ?? false,
        order: opts.order ?? 0,
        seq: seq++,
      };
      entries.set(slice.key, entry);
      return () => {
        if (entries.get(slice.key) === entry) entries.delete(slice.key);
      };
    },
    slices: () => ordered().map((e) => e.slice.key),
    capture,
    async save(slot, extra) {
      let file: SaveFile;
      try {
        file = capture(slot, extra);
      } catch (error) {
        saveLog.error(`save to ${slot} refused`, error);
        return { ok: false, error: message(error) };
      }
      try {
        await storage.set(keys.save + slot, file);
      } catch (error) {
        saveLog.warn(`save to ${slot} failed`, error);
        return { ok: false, error: message(error) };
      }
      saveLog.info(`saved slot ${slot} (${Object.keys(file.slices).length} slices)`);
      return { ok: true, file };
    },
    read,
    apply,
    async load(slot) {
      const result = await read(slot);
      return result.kind === 'file' ? apply(result.file) : result;
    },
    async list() {
      let all: readonly string[];
      try {
        all = await storage.keys();
      } catch (error) {
        saveLog.warn('could not list saves', error);
        return [];
      }
      const slots = all
        .filter((k) => k.startsWith(keys.save))
        .map((k) => k.slice(keys.save.length));
      const out: SaveSummary[] = [];
      for (const slot of slots.sort()) {
        let raw: unknown;
        try {
          raw = await storage.get(keys.save + slot);
        } catch (error) {
          out.push({ slot, status: 'damaged', reason: `unreadable: ${message(error)}` });
          continue;
        }
        const parsed = FileSchema.safeParse(raw);
        if (!parsed.success) {
          out.push({ slot, status: 'damaged', reason: zodIssues(parsed.error) });
          continue;
        }
        const { savedAt, gameVersion: version, meta, thumbnail } = parsed.data;
        out.push({ slot, status: 'ok', savedAt, gameVersion: version, meta, thumbnail });
      }
      return out;
    },
    async idle() {
      while (pending.size > 0) await Promise.allSettled([...pending]);
    },
  };
}
