import { describe, expect, it, vi } from 'vitest';
import type { DebugFolder } from './panel';
import { getDebugFolders, registerDebugFolder, subscribeDebugFolders } from './panel';

const folder = (): DebugFolder => ({ go: { kind: 'button', run: () => {} } });

describe('debug panel registry', () => {
  it('adds, replaces and removes folders, notifying subscribers', () => {
    const listener = vi.fn();
    const unsubscribe = subscribeDebugFolders(listener);
    const a1 = folder();
    const removeA1 = registerDebugFolder('a', a1);
    const removeB = registerDebugFolder('b', folder());
    const a2 = folder();
    const removeA2 = registerDebugFolder('a', a2);
    expect(getDebugFolders().map(([n]) => n)).toEqual(['b', 'a']);
    expect(getDebugFolders().find(([n]) => n === 'a')?.[1]).toBe(a2);

    // Removing the replaced registration must not remove its replacement.
    removeA1();
    expect(getDebugFolders()).toHaveLength(2);
    removeA2();
    removeB();
    expect(getDebugFolders()).toEqual([]);
    expect(listener).toHaveBeenCalledTimes(5);
    unsubscribe();
  });

  it('keeps the snapshot identity until something changes', () => {
    const remove = registerDebugFolder('x', folder());
    const snapshot = getDebugFolders();
    expect(getDebugFolders()).toBe(snapshot);
    remove();
    expect(getDebugFolders()).not.toBe(snapshot);
  });
});
