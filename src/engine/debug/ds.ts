/**
 * `window.__DS__`, the debug and test hook (ARCHITECTURE §19). Present in dev and test builds, and
 * in production only with `?debug`. Modules expose entries with {@link exposeDebug}; when the hook
 * is off that is a no-op, so call sites need no guards.
 */

export type DebugHook = Record<string, unknown>;

declare global {
  interface Window {
    __DS__?: DebugHook;
  }
}

let hook: DebugHook | null = null;
const stateProviders = new Map<string, () => unknown>();

/** Creates `window.__DS__`. Call once at startup when the hook should exist. */
export function enableDebugHook(): void {
  hook ??= {
    // Turns true once the game is loaded and playable; E2E waits on it.
    ready: false,
    /** One field per registered provider (see {@link exposeDebugState}). */
    state: () => Object.fromEntries([...stateProviders].map(([key, get]) => [key, get()])),
  };
  window.__DS__ = hook;
}

/**
 * Adds a field to `__DS__.state()`: `flow` from the app, `sim` from the scheduler, later the
 * player, clock and weather. Returns a function that removes it again.
 */
export function exposeDebugState(key: string, get: () => unknown): () => void {
  if (!hook) return () => {};
  stateProviders.set(key, get);
  return () => {
    if (stateProviders.get(key) === get) stateProviders.delete(key);
  };
}

export function isDebugHookEnabled(): boolean {
  return hook !== null;
}

/** Sets `__DS__[name]`. Returns a function that removes it again (if still the same value). */
export function exposeDebug(name: string, value: unknown): () => void {
  const target = hook;
  if (!target) return () => {};
  target[name] = value;
  return () => {
    if (target[name] === value) delete target[name];
  };
}
