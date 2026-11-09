import { del, get, keys, set } from 'idb-keyval';
import type { SaveStorage } from './types';

/** IndexedDB through idb-keyval's default store (ARCHITECTURE §17). */
export function createIdbStorage(): SaveStorage {
  return {
    get: (key) => get(key),
    set: (key, value) => set(key, value),
    del: (key) => del(key),
    keys: async () => (await keys()).filter((k): k is string => typeof k === 'string'),
  };
}

/** In memory, with structured clones like IndexedDB's (tests; browsers without IndexedDB). */
export function createMemoryStorage(
  initial: Readonly<Record<string, unknown>> = {},
): SaveStorage & {
  readonly data: Map<string, unknown>;
} {
  const data = new Map<string, unknown>(Object.entries(initial));
  return {
    data,
    get: async (key) => (data.has(key) ? structuredClone(data.get(key)) : undefined),
    set: async (key, value) => {
      data.set(key, structuredClone(value));
    },
    del: async (key) => {
      data.delete(key);
    },
    keys: async () => [...data.keys()],
  };
}
