import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRefCache } from './cache';

const GRACE = 1000;

/** A loader whose loads resolve when the test says so. */
function controlledLoader() {
  const pending = new Map<string, { resolve: (v: string) => void; reject: (e: Error) => void }>();
  const signals = new Map<string, AbortSignal>();
  const load = vi.fn(
    (key: string, signal: AbortSignal) =>
      new Promise<string>((resolve, reject) => {
        pending.set(key, { resolve, reject });
        signals.set(key, signal);
      }),
  );
  return {
    load,
    signals,
    finish: (key: string) => pending.get(key)?.resolve(`value:${key}`),
    fail: (key: string) => pending.get(key)?.reject(new Error(`boom ${key}`)),
  };
}

function setup() {
  const loader = controlledLoader();
  const dispose = vi.fn();
  const cache = createRefCache<string, string>({ load: loader.load, dispose, graceMs: GRACE });
  return { cache, loader, dispose };
}

describe('ref-counted cache', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('loads once for every holder and disposes after the last release and the grace period', async () => {
    const { cache, loader, dispose } = setup();
    const a = cache.acquire('k');
    const b = cache.acquire('k');
    loader.finish('k');
    expect(await a).toBe('value:k');
    expect(await b).toBe('value:k');
    expect(loader.load).toHaveBeenCalledTimes(1);
    expect(cache.refs('k')).toBe(2);

    cache.release('k');
    await vi.advanceTimersByTimeAsync(GRACE * 5);
    expect(dispose).not.toHaveBeenCalled();

    cache.release('k');
    await vi.advanceTimersByTimeAsync(GRACE - 1);
    expect(dispose).not.toHaveBeenCalled();
    expect(cache.stats()).toEqual({ entries: 1, loading: 0, refs: 0, idle: 1 });
    await vi.advanceTimersByTimeAsync(1);
    expect(dispose).toHaveBeenCalledWith('value:k', 'k');
    expect(cache.peek('k')).toBeUndefined();
    expect(cache.stats().entries).toBe(0);
  });

  it('keeps an asset that is acquired again within the grace period', async () => {
    const { cache, loader, dispose } = setup();
    const first = cache.acquire('k');
    loader.finish('k');
    await first;
    cache.release('k');
    await vi.advanceTimersByTimeAsync(GRACE / 2);
    expect(await cache.acquire('k')).toBe('value:k');
    await vi.advanceTimersByTimeAsync(GRACE * 2);
    expect(dispose).not.toHaveBeenCalled();
    expect(loader.load).toHaveBeenCalledTimes(1);
  });

  it('reloads after disposal', async () => {
    const { cache, loader } = setup();
    const first = cache.acquire('k');
    loader.finish('k');
    await first;
    cache.release('k');
    await vi.advanceTimersByTimeAsync(GRACE);
    const again = cache.acquire('k');
    loader.finish('k');
    await again;
    expect(loader.load).toHaveBeenCalledTimes(2);
  });

  it('rejects a release without an acquire', () => {
    const { cache } = setup();
    expect(() => cache.release('k')).toThrow(/without a matching acquire/);
    void cache.acquire('k');
    cache.release('k');
    expect(() => cache.release('k')).toThrow(/without a matching acquire/);
  });

  it('forgets a failed load so the next acquire retries', async () => {
    const { cache, loader } = setup();
    const a = cache.acquire('k');
    const b = cache.acquire('k');
    loader.fail('k');
    await expect(a).rejects.toThrow('boom k');
    await expect(b).rejects.toThrow('boom k');
    expect(cache.stats().entries).toBe(0);
    const retry = cache.acquire('k');
    loader.finish('k');
    expect(await retry).toBe('value:k');
    expect(loader.load).toHaveBeenCalledTimes(2);
  });

  it('aborts a load nobody holds any more and disposes its late value', async () => {
    const { cache, loader, dispose } = setup();
    void cache.acquire('k');
    cache.release('k');
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(loader.signals.get('k')?.aborted).toBe(true);
    expect(cache.stats().entries).toBe(0);
    loader.finish('k');
    await vi.advanceTimersByTimeAsync(0);
    expect(dispose).toHaveBeenCalledWith('value:k', 'k');
  });

  it('starts the grace period of a prefetch when its load finishes', async () => {
    const { cache, loader, dispose } = setup();
    const p = cache.prefetch('k');
    await vi.advanceTimersByTimeAsync(GRACE * 3);
    expect(loader.signals.get('k')?.aborted).toBe(false);
    loader.finish('k');
    expect(await p).toBe('value:k');
    expect(cache.refs('k')).toBe(0);
    await vi.advanceTimersByTimeAsync(GRACE);
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('clears everything at once, loaded or loading', async () => {
    const { cache, loader, dispose } = setup();
    const a = cache.acquire('a');
    void cache.acquire('b');
    loader.finish('a');
    await a;
    cache.clear();
    expect(dispose).toHaveBeenCalledWith('value:a', 'a');
    expect(loader.signals.get('b')?.aborted).toBe(true);
    expect(cache.keys()).toEqual([]);
  });

  it('lets holders release refs that clear dropped, once each (owner disposed first)', async () => {
    const { cache, loader } = setup();
    const a = cache.acquire('a');
    void cache.acquire('a');
    loader.finish('a');
    await a;
    cache.clear();
    expect(() => cache.release('a')).not.toThrow();
    expect(() => cache.release('a')).not.toThrow();
    // A third release was never acquired: still a bug.
    expect(() => cache.release('a')).toThrow(/without a matching acquire/);
    expect(() => cache.release('never')).toThrow(/without a matching acquire/);
  });
});
