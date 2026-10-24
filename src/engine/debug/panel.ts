/**
 * The debug panel bridge (ARCHITECTURE §19): modules register named folders of controls here,
 * and the lazily loaded leva panel (`DebugPanel.tsx`, `?debug` only) renders them. Registering
 * is cheap and works with the panel absent, so call sites need no `?debug` checks.
 */

export type DebugControl =
  | { readonly kind: 'toggle'; get(): boolean; set(value: boolean): void }
  | {
      readonly kind: 'number';
      readonly min: number;
      readonly max: number;
      readonly step: number;
      get(): number;
      set(value: number): void;
    }
  | {
      readonly kind: 'select';
      readonly options: readonly string[];
      get(): string;
      set(value: string): void;
    }
  | { readonly kind: 'button'; run(): void };

export type DebugFolder = Readonly<Record<string, DebugControl>>;

type Entry = readonly [name: string, folder: DebugFolder];

let folders: readonly Entry[] = [];
const listeners = new Set<() => void>();

const notify = (): void => {
  for (const listener of listeners) listener();
};

/** Adds (or replaces) a folder. Returns a function that removes it. */
export function registerDebugFolder(name: string, folder: DebugFolder): () => void {
  folders = [...folders.filter(([n]) => n !== name), [name, folder]];
  notify();
  return () => {
    const before = folders.length;
    folders = folders.filter(([n, f]) => !(n === name && f === folder));
    if (folders.length !== before) notify();
  };
}

/** For `useSyncExternalStore`: the snapshot is a new array only when folders change. */
export function getDebugFolders(): readonly Entry[] {
  return folders;
}

export function subscribeDebugFolders(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
