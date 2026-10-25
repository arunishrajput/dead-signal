/**
 * A ref-counted cache with deferred disposal (ARCHITECTURE §18). `acquire` loads once and shares
 * the value; when the last holder releases it, disposal waits a grace period so an asset that
 * leaves and comes straight back (a chunk at the ring edge, a remount) isn't reloaded. A load
 * whose refs all go away before it finishes is aborted at the end of the grace period, and its
 * value is disposed as soon as it arrives.
 */

export type Timers = {
  readonly setTimeout: (fn: () => void, ms: number) => unknown;
  readonly clearTimeout: (handle: unknown) => void;
};

const REAL_TIMERS: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (handle) => globalThis.clearTimeout(handle as ReturnType<typeof setTimeout>), // ours
};

export type RefCacheOptions<K, V> = {
  readonly load: (key: K, signal: AbortSignal) => Promise<V>;
  readonly dispose: (value: V, key: K) => void;
  /** How long an unreferenced value stays loaded. */
  readonly graceMs: number;
  readonly timers?: Timers;
};

export type RefCacheStats = {
  /** Values loaded or loading. */
  readonly entries: number;
  readonly loading: number;
  /** Total refs held. */
  readonly refs: number;
  /** Unreferenced entries waiting out the grace period. */
  readonly idle: number;
};

export type RefCache<K, V> = {
  /** Takes a ref and resolves with the (shared) value. Pair every call with {@link release}. */
  acquire: (key: K) => Promise<V>;
  release: (key: K) => void;
  /** Loads without taking a ref: kept for the grace period, then disposed unless acquired. */
  prefetch: (key: K) => Promise<V>;
  /** The value if it's loaded, without taking a ref. */
  peek: (key: K) => V | undefined;
  refs: (key: K) => number;
  keys: () => K[];
  stats: () => RefCacheStats;
  /**
   * Disposes everything now, refs or not (unmount, renderer loss). Refs still held then may be
   * released afterwards without error: on an unmount the owner disposes the cache before its
   * children's cleanups run.
   */
  clear: () => void;
};

type Entry<V> = {
  refs: number;
  readonly promise: Promise<V>;
  value: V | undefined;
  loading: boolean;
  timer: unknown;
  readonly abort: AbortController;
  /** Removed from the cache (grace expired or cleared): a late value is disposed on arrival. */
  evicted: boolean;
};

export function createRefCache<K, V>(options: RefCacheOptions<K, V>): RefCache<K, V> {
  const { load, dispose, graceMs } = options;
  const timers = options.timers ?? REAL_TIMERS;
  const entries = new Map<K, Entry<V>>();
  /** Refs that `clear` dropped, still to be released by their holders (each without error). */
  const forgiven = new Map<K, number>();

  function evict(key: K, entry: Entry<V>): void {
    if (entry.refs > 0 || entry.evicted) return;
    entry.evicted = true;
    if (entries.get(key) === entry) entries.delete(key);
    if (entry.timer !== undefined) timers.clearTimeout(entry.timer);
    entry.timer = undefined;
    if (entry.loading) entry.abort.abort();
    else if (entry.value !== undefined) dispose(entry.value, key);
  }

  function scheduleEviction(key: K, entry: Entry<V>): void {
    if (entry.timer !== undefined || entry.evicted) return;
    entry.timer = timers.setTimeout(() => {
      entry.timer = undefined;
      evict(key, entry);
    }, graceMs);
  }

  function entryFor(key: K): Entry<V> {
    const existing = entries.get(key);
    if (existing) return existing;
    const abort = new AbortController();
    const entry: Entry<V> = {
      refs: 0,
      value: undefined,
      loading: true,
      timer: undefined,
      abort,
      evicted: false,
      promise: load(key, abort.signal).then(
        (value) => {
          entry.loading = false;
          if (entry.evicted) {
            dispose(value, key);
            throw new Error(`asset ${String(key)} was released before it finished loading`);
          }
          entry.value = value;
          if (entry.refs === 0) scheduleEviction(key, entry);
          return value;
        },
        (error: unknown) => {
          entry.loading = false;
          // Forget failures so the next acquire retries.
          if (entries.get(key) === entry) entries.delete(key);
          if (entry.timer !== undefined) timers.clearTimeout(entry.timer);
          throw error;
        },
      ),
    };
    // Holders that drop the promise (prefetch, evicted loads) mustn't surface as unhandled.
    entry.promise.catch(() => {});
    entries.set(key, entry);
    return entry;
  }

  return {
    acquire: (key) => {
      const entry = entryFor(key);
      entry.refs++;
      if (entry.timer !== undefined) {
        timers.clearTimeout(entry.timer);
        entry.timer = undefined;
      }
      return entry.promise;
    },
    release: (key) => {
      const entry = entries.get(key);
      if (entry === undefined || entry.refs === 0) {
        const owed = forgiven.get(key) ?? 0;
        if (entry === undefined && owed > 0) {
          if (owed === 1) forgiven.delete(key);
          else forgiven.set(key, owed - 1);
          return;
        }
        throw new Error(`release(${String(key)}) without a matching acquire`);
      }
      entry.refs--;
      if (entry.refs === 0) scheduleEviction(key, entry);
    },
    prefetch: (key) => {
      const entry = entryFor(key);
      if (entry.refs === 0 && !entry.loading) scheduleEviction(key, entry);
      return entry.promise;
    },
    peek: (key) => entries.get(key)?.value,
    refs: (key) => entries.get(key)?.refs ?? 0,
    keys: () => [...entries.keys()],
    stats: () => {
      let loading = 0;
      let refs = 0;
      let idle = 0;
      for (const e of entries.values()) {
        if (e.loading) loading++;
        refs += e.refs;
        if (e.refs === 0) idle++;
      }
      return { entries: entries.size, loading, refs, idle };
    },
    clear: () => {
      for (const [key, entry] of [...entries]) {
        if (entry.refs > 0) forgiven.set(key, (forgiven.get(key) ?? 0) + entry.refs);
        entry.refs = 0;
        evict(key, entry);
      }
    },
  };
}
