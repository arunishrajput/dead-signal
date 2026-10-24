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

/** Creates `window.__DS__`. Call once at startup when the hook should exist. */
export function enableDebugHook(): void {
  // `ready` turns true once the scene is playable; E2E waits on it.
  hook ??= { ready: false };
  window.__DS__ = hook;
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
