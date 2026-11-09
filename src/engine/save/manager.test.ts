import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createSaveManager, prepareSlice } from './manager';
import { createMemoryStorage } from './storage';
import { coverCrop } from './thumbnail';
import type { SaveFile, SaveSlice, SaveStorage } from './types';

const KEYS = { save: 'ds:save:', quarantine: 'ds:quarantine:' } as const;

function setup(storage: SaveStorage = createMemoryStorage()) {
  let t = 1_000;
  const manager = createSaveManager({
    storage,
    format: 'test-save',
    gameVersion: '0.12.0',
    keys: KEYS,
    now: () => t++,
  });
  return { manager, storage };
}

/** A slice over a mutable value, recording what it was given. */
function valueSlice<T>(key: string, schema: z.ZodType<T>, initial: T, version = 1) {
  const state = { value: initial, applied: [] as T[] };
  const slice: SaveSlice<T> = {
    key,
    version,
    schema,
    serialize: () => state.value,
    deserialize: (data) => {
      state.value = data;
      state.applied.push(data);
    },
  };
  return { slice, state };
}

const Pos = z.object({ x: z.number(), z: z.number() });

describe('save manager', () => {
  it('round-trips every slice through storage, in order', async () => {
    const { manager, storage } = setup();
    const order: string[] = [];
    const player = valueSlice('player', Pos, { x: 3, z: -4 });
    const flags = valueSlice('flags', z.record(z.string(), z.boolean()), { 'a.b': true });
    const clock = valueSlice('clock', z.object({ minutes: z.number() }), { minutes: 1200 });
    for (const v of [player, flags, clock]) {
      const { slice } = v as { slice: SaveSlice<unknown> };
      const deserialize = slice.deserialize;
      slice.deserialize = (d: unknown) => {
        order.push(slice.key);
        deserialize(d);
      };
    }
    manager.register(player.slice, { required: true });
    manager.register(flags.slice);
    manager.register(clock.slice, { required: true, order: -1 });
    expect(manager.slices()).toEqual(['clock', 'player', 'flags']);

    const saved = await manager.save('slot-1', { meta: { chapter: 1, time: '22:10' } });
    expect(saved.ok).toBe(true);
    const stored = (storage as ReturnType<typeof createMemoryStorage>).data.get('ds:save:slot-1');
    expect(stored).toMatchObject({
      format: 'test-save',
      gameVersion: '0.12.0',
      slot: 'slot-1',
      meta: { chapter: 1, time: '22:10' },
      slices: { player: { v: 1, data: { x: 3, z: -4 } } },
    });

    player.state.value = { x: 0, z: 0 };
    flags.state.value = {};
    clock.state.value = { minutes: 0 };
    const loaded = await manager.load('slot-1');
    expect(loaded).toMatchObject({ kind: 'loaded', skipped: [], missing: [], quarantined: null });
    expect(player.state.value).toEqual({ x: 3, z: -4 });
    expect(flags.state.value).toEqual({ 'a.b': true });
    expect(clock.state.value).toEqual({ minutes: 1200 });
    expect(order).toEqual(['clock', 'player', 'flags']);
  });

  it('reports an empty slot', async () => {
    const { manager } = setup();
    expect(await manager.load('slot-2')).toEqual({ kind: 'empty' });
  });

  it('migrates a slice from v1 to v3 through the chain', async () => {
    const storage = createMemoryStorage();
    // Written by an older game: the player as a v1 tuple.
    const old = setup(storage);
    const v1 = valueSlice('player', z.tuple([z.number(), z.number()]), [5, 7] as [number, number]);
    old.manager.register(v1.slice);
    await old.manager.save('auto');

    const { manager } = setup(storage);
    const V3 = z.object({ pos: Pos, yawDeg: z.number() });
    const v3 = valueSlice('player', V3, { pos: { x: 0, z: 0 }, yawDeg: 0 }, 3);
    const steps: number[] = [];
    v3.slice = {
      ...v3.slice,
      migrations: {
        1: (old) => {
          steps.push(1);
          const [x, z] = old as [number, number];
          return { x, z };
        },
        2: (old) => {
          steps.push(2);
          return { pos: old, yawDeg: 90 };
        },
      },
    };
    manager.register(v3.slice);
    const loaded = await manager.load('auto');
    expect(loaded.kind).toBe('loaded');
    expect(steps).toEqual([1, 2]);
    expect(v3.state.value).toEqual({ pos: { x: 5, z: 7 }, yawDeg: 90 });
  });

  it('fails a slice saved by a newer game or with a gap in its migrations', () => {
    const slice = valueSlice('player', Pos, { x: 0, z: 0 }, 3).slice;
    expect(prepareSlice(slice, { v: 4, data: {} })).toMatchObject({ ok: false });
    expect(prepareSlice(slice, { v: 1, data: {} })).toEqual({
      ok: false,
      reason: 'no migration from v1',
    });
    const throwing = {
      ...slice,
      migrations: {
        2: () => {
          throw new Error('bad');
        },
      },
    };
    expect(prepareSlice(throwing, { v: 2, data: {} })).toEqual({
      ok: false,
      reason: 'migration from v2 failed: bad',
    });
  });

  it('quarantines a corrupted file and never deletes its data', async () => {
    const storage = createMemoryStorage({ 'ds:save:slot-3': { format: 'test-save', slot: 3 } });
    const { manager } = setup(storage);
    manager.register(valueSlice('player', Pos, { x: 1, z: 1 }).slice);

    const summary = await manager.list();
    expect(summary).toEqual([{ slot: 'slot-3', status: 'damaged', reason: expect.any(String) }]);

    const result = await manager.load('slot-3');
    expect(result).toMatchObject({ kind: 'damaged', quarantined: 'ds:quarantine:1000-slot-3' });
    await manager.idle();
    expect(storage.data.has('ds:save:slot-3')).toBe(false);
    expect(storage.data.get('ds:quarantine:1000-slot-3')).toMatchObject({
      slot: 'slot-3',
      file: { format: 'test-save', slot: 3 },
    });
    // Not this game's file at all (another format, or not an object).
    storage.data.set('ds:save:slot-1', 'garbage');
    expect((await manager.load('slot-1')).kind).toBe('damaged');
  });

  it('applies the rest when an optional slice fails, keeping a copy of the file', async () => {
    const { manager, storage } = setup();
    const player = valueSlice('player', Pos, { x: 9, z: 9 });
    const ai = valueSlice('ai', z.object({ seen: z.number() }), { seen: 2 });
    manager.register(player.slice, { required: true });
    manager.register(ai.slice);
    await manager.save('slot-1');
    // Damage only the AI's data.
    const key = 'ds:save:slot-1';
    const file = (storage as ReturnType<typeof createMemoryStorage>).data.get(key) as SaveFile;
    (storage as ReturnType<typeof createMemoryStorage>).data.set(key, {
      ...file,
      slices: { ...file.slices, ai: { v: 1, data: { seen: 'lots' } } },
    });
    player.state.value = { x: 0, z: 0 };
    ai.state.value = { seen: 0 };

    const result = await manager.load('slot-1');
    expect(result).toMatchObject({
      kind: 'loaded',
      skipped: [{ key: 'ai', reason: expect.stringContaining('seen') }],
      quarantined: 'ds:quarantine:1001-slot-1',
    });
    expect(player.state.value).toEqual({ x: 9, z: 9 });
    expect(ai.state.applied).toEqual([]);
    await manager.idle();
    // The slot stays (it still loads); the copy is kept.
    const data = (storage as ReturnType<typeof createMemoryStorage>).data;
    expect(data.has(key)).toBe(true);
    expect(data.has('ds:quarantine:1001-slot-1')).toBe(true);
  });

  it('applies nothing and quarantines the file when a required slice fails', async () => {
    const { manager, storage } = setup();
    const player = valueSlice('player', Pos, { x: 9, z: 9 });
    const flags = valueSlice('flags', z.record(z.string(), z.boolean()), { a: true });
    manager.register(flags.slice);
    manager.register(player.slice, { required: true });
    const data = (storage as ReturnType<typeof createMemoryStorage>).data;
    data.set('ds:save:auto', {
      format: 'test-save',
      gameVersion: '0.11.0',
      savedAt: 5,
      slot: 'auto',
      meta: {},
      slices: { player: { v: 1, data: { x: 'nine' } }, flags: { v: 1, data: { b: true } } },
    });
    flags.state.value = {};

    const result = await manager.load('auto');
    expect(result).toMatchObject({ kind: 'failed', failures: [{ key: 'player' }] });
    expect(flags.state.applied).toEqual([]);
    await manager.idle();
    expect(data.has('ds:save:auto')).toBe(false);
    expect([...data.keys()].some((k) => k.startsWith('ds:quarantine:'))).toBe(true);
  });

  it('keeps fresh state for slices a file does not have', async () => {
    const { manager } = setup();
    const player = valueSlice('player', Pos, { x: 1, z: 2 });
    manager.register(player.slice);
    await manager.save('slot-2');
    const radio = valueSlice('radio', z.object({ khz: z.number() }), { khz: 1179 });
    manager.register(radio.slice);
    const result = await manager.load('slot-2');
    expect(result).toMatchObject({ kind: 'loaded', missing: ['radio'] });
    expect(radio.state.applied).toEqual([]);
  });

  it('refuses to write a save whose slice does not validate its own snapshot', async () => {
    const { manager, storage } = setup();
    const broken = valueSlice('player', Pos, { x: Number.NaN, z: 0 } as { x: number; z: number });
    broken.slice = { ...broken.slice, schema: Pos.extend({ x: z.number().finite() }) };
    manager.register(broken.slice);
    const result = await manager.save('slot-1');
    expect(result).toMatchObject({ ok: false, error: expect.stringContaining('player') });
    expect(await storage.keys()).toEqual([]);
  });

  it('reports a storage failure instead of throwing', async () => {
    const failing: SaveStorage = {
      ...createMemoryStorage(),
      set: () => Promise.reject(new Error('QuotaExceededError')),
    };
    const { manager } = setup(failing);
    manager.register(valueSlice('player', Pos, { x: 0, z: 0 }).slice);
    expect(await manager.save('slot-1')).toEqual({ ok: false, error: 'QuotaExceededError' });
  });

  it('lists the slots with their meta and thumbnails', async () => {
    const { manager } = setup();
    manager.register(valueSlice('player', Pos, { x: 0, z: 0 }).slice);
    await manager.save('slot-2', { meta: { chapter: 2 }, thumbnail: 'data:image/jpeg;base64,AA' });
    await manager.save('auto', { meta: { chapter: 1 } });
    expect(await manager.list()).toEqual([
      { slot: 'auto', status: 'ok', savedAt: 1001, gameVersion: '0.12.0', meta: { chapter: 1 } },
      {
        slot: 'slot-2',
        status: 'ok',
        savedAt: 1000,
        gameVersion: '0.12.0',
        meta: { chapter: 2 },
        thumbnail: 'data:image/jpeg;base64,AA',
      },
    ]);
  });

  it('refuses a second slice with the same key and frees it on unregister', () => {
    const { manager } = setup();
    const off = manager.register(valueSlice('player', Pos, { x: 0, z: 0 }).slice);
    expect(() => manager.register(valueSlice('player', Pos, { x: 0, z: 0 }).slice)).toThrow();
    off();
    expect(manager.slices()).toEqual([]);
  });
});

describe('thumbnail crop', () => {
  it('fills the thumbnail from the frame’s centre without stretching', () => {
    // A 1920×1200 frame into 16:9: the top and bottom are cut.
    expect(coverCrop(1920, 1200, 256, 144)).toEqual({ sx: 0, sy: 60, sw: 1920, sh: 1080 });
    // A tall frame: the sides are cut.
    const tall = coverCrop(1000, 1000, 256, 144);
    expect(tall.sw).toBe(1000);
    expect(tall.sh).toBeCloseTo(562.5);
    expect(tall.sy).toBeCloseTo(218.75);
  });
});
