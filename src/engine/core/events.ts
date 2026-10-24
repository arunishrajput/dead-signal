import { log } from './log';

/**
 * Typed, synchronous event bus (ARCHITECTURE §8) for discrete events between systems. Not for
 * per-frame streams: use query APIs for those.
 */
export type EventBus<M extends Record<string, unknown>> = {
  /** Subscribes; returns the unsubscribe function (call it on dispose). */
  on<K extends keyof M & string>(type: K, fn: (event: M[K]) => void): () => void;
  /** Calls every listener of `type` now, in subscription order. */
  emit<K extends keyof M & string>(type: K, event: M[K]): void;
  listenerCount(type: keyof M & string): number;
  clear(): void;
};

export type EventBusOptions = {
  /** A listener threw. Defaults to `log.error` under the `events` namespace. */
  readonly onListenerError?: (type: string, error: unknown) => void;
  /** Nested emits deeper than this are dropped as a runaway cycle (default 32). */
  readonly maxDepth?: number;
};

type Listener = {
  readonly fn: (event: never) => void;
  active: boolean;
};

const events = log.logger('events');

export function createEventBus<M extends Record<string, unknown>>(
  options: EventBusOptions = {},
): EventBus<M> {
  const onListenerError =
    options.onListenerError ??
    ((type: string, error: unknown) => events.error(`listener for '${type}' threw`, error));
  const maxDepth = options.maxDepth ?? 32;
  // Copy-on-write lists: on/off replace the array, so an emit in progress keeps iterating the list
  // it started with. Listeners added mid-emit wait for the next emit; removed ones stop at once.
  const lists = new Map<string, readonly Listener[]>();
  let depth = 0;

  return {
    on(type, fn) {
      const listener: Listener = { fn, active: true };
      lists.set(type, [...(lists.get(type) ?? []), listener]);
      return () => {
        if (!listener.active) return;
        listener.active = false;
        const remaining = (lists.get(type) ?? []).filter((l) => l !== listener);
        if (remaining.length > 0) lists.set(type, remaining);
        else lists.delete(type);
      };
    },
    emit(type, event) {
      const list = lists.get(type);
      if (!list) return;
      if (depth >= maxDepth) {
        events.error(`'${type}' dropped: emits nested ${maxDepth} deep (a listener cycle?)`);
        return;
      }
      depth++;
      try {
        for (const listener of list) {
          if (!listener.active) continue;
          try {
            // Sound: `on(type, fn)` only ever stores fn under its own `type`.
            (listener.fn as (e: M[typeof type]) => void)(event);
          } catch (error) {
            onListenerError(type, error);
          }
        }
      } finally {
        depth--;
      }
    },
    listenerCount(type) {
      return lists.get(type)?.length ?? 0;
    },
    clear() {
      for (const list of lists.values()) for (const l of list) l.active = false;
      lists.clear();
    },
  };
}
