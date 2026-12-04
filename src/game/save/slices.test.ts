import { AI_TUNING } from '@content/tuning/ai';
import { DIRECTOR_TUNING } from '@content/tuning/director';
import { FEAR_TUNING } from '@content/tuning/fear';
import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import { RADIO_ITEM_TUNING } from '@content/tuning/radio-item';
import { prepareSlice } from '@engine/save/manager';
import { createMemoryStorage } from '@engine/save/storage';
import type { SaveSlice } from '@engine/save/types';
import { createCreatureRoster } from '@game/ai/creature-roster';
import type { CreatureRuntime } from '@game/ai/creature-runtime';
import { createDirector } from '@game/ai/director/director';
import { createFearState } from '@game/ai/fear/fear';
import {
  createPlayerHabits,
  emptyHabitsSave,
  recordFooled,
  recordHide,
  recordPass,
} from '@game/ai/habits';
import { createGameTime } from '@game/atmosphere/time';
import { createWeather } from '@game/atmosphere/weather';
import { createGameEvents } from '@game/events';
import { addItem } from '@game/items/inventory';
import { createFlashlight } from '@game/player/flashlight';
import { createPlayerPose } from '@game/player/pose';
import { createRadioItemState } from '@game/radio/radio-item';
import { createPlayStores, resetPlayStores } from '@game/stores/play-stores';
import { describe, expect, it } from 'vitest';
import { createGameSaveManager, registerGameSlices } from './game-saves';
import {
  createAiSlice,
  createInventorySlice,
  createNarrativeSlice,
  createPlayerSlice,
  createRadioSlice,
  createStorySlice,
  createWorldSlice,
} from './slices';

/** Serializes, checks the snapshot against the slice's schema, and applies it back. */
function roundTrip<T>(slice: SaveSlice<T>): T {
  const data = structuredClone(slice.serialize());
  const parsed = slice.schema.parse(data);
  slice.deserialize(parsed);
  return parsed;
}

/** A roster with no runtime (nothing abroad). */
const noRoster = () => createCreatureRoster({ current: null });

describe('player slice', () => {
  it('saves where the player stands and faces and the torch, and moves the pose back', () => {
    const pose = createPlayerPose([12.34567, 3.2, -40], 90);
    const torch = createFlashlight(FLASHLIGHT_TUNING);
    torch.on = true;
    torch.charge = 0.42;
    const slice = createPlayerSlice(pose, torch);
    const data = slice.serialize();
    expect(data).toEqual({
      feet: [12.346, 3.2, -40],
      yawDeg: 90,
      torch: { on: true, charge: 0.42 },
    });

    const fresh = createPlayerPose([0, 0, 0], 0);
    const freshTorch = createFlashlight(FLASHLIGHT_TUNING);
    createPlayerSlice(fresh, freshTorch).deserialize(slice.schema.parse(data));
    expect([fresh.x, fresh.y, fresh.z]).toEqual([12.346, 3.2, -40]);
    expect(fresh.yawRad).toBeCloseTo(Math.PI / 2);
    expect(freshTorch).toMatchObject({ on: true, charge: 0.42 });
  });

  it('rejects a position that is not a number', () => {
    const slice = createPlayerSlice(createPlayerPose(), createFlashlight(FLASHLIGHT_TUNING));
    expect(
      slice.schema.safeParse({ feet: [0, null, 0], yawDeg: 0, torch: { on: false, charge: 1 } })
        .success,
    ).toBe(false);
  });
});

describe('inventory slice', () => {
  it('round-trips slots, hands, pouch, letters and tales', () => {
    const play = createPlayStores();
    let inv = play.inventory.getState();
    inv = addItem(inv, 'item:cell', 3).inv;
    inv = addItem(inv, 'item:matches', 1).inv;
    inv = addItem(inv, 'item:key-dhaba-back-room', 1).inv;
    inv = { ...inv, letters: ['doc:jan-vani'], tales: [] };
    play.inventory.setState(inv, true);
    const slice = createInventorySlice(play.inventory);
    const before = play.inventory.getState();
    roundTrip(slice);
    expect(play.inventory.getState()).toEqual(before);
  });

  it('drops items this build does not know and keeps the tuning’s slot count', () => {
    const play = createPlayStores();
    const slice = createInventorySlice(play.inventory);
    slice.deserialize(
      slice.schema.parse({
        slots: [
          { item: 'item:cell', count: 2, charges: null },
          { item: 'item:old-lantern', count: 1, charges: null },
          ...Array.from({ length: 12 }, () => null),
        ],
        equipment: ['item:torch', 'item:walkman'],
        pouch: [],
        letters: [],
        tales: [],
      }),
    );
    const inv = play.inventory.getState();
    expect(inv.slots).toHaveLength(8);
    expect(inv.slots[0]).toEqual({ item: 'item:cell', count: 2, charges: null });
    expect(inv.slots[1]).toBeNull();
    expect(inv.equipment).toEqual(['item:torch']);
  });

  it('rejects a stack without a count', () => {
    const slice = createInventorySlice(createPlayStores().inventory);
    const bad = { ...slice.serialize(), slots: [{ item: 'item:cell', charges: null }] };
    expect(slice.schema.safeParse(bad).success).toBe(false);
  });
});

describe('world, narrative, radio and AI slices', () => {
  it('round-trips the world deltas', () => {
    const play = createPlayStores();
    play.world.setState({
      unlocked: ['door:a'],
      taken: ['pickup:b', 'pickup:c'],
      emptied: [],
      lit: ['poi:sthaan-ghat'],
    });
    const slice = createWorldSlice(play.world);
    const data = slice.serialize();
    play.world.setState({ unlocked: [], taken: [], emptied: [], lit: [] });
    slice.deserialize(slice.schema.parse(data));
    expect(play.world.getState()).toEqual({
      unlocked: ['door:a'],
      taken: ['pickup:b', 'pickup:c'],
      emptied: [],
      lit: ['poi:sthaan-ghat'],
    });
  });

  it('migrates v1 world deltas (before the shrines) to v2', () => {
    const slice = createWorldSlice(createPlayStores().world);
    const prepared = prepareSlice(slice, {
      v: 1,
      data: { unlocked: ['door:a'], taken: [], emptied: ['box:b'] },
    });
    expect(prepared).toEqual({
      ok: true,
      data: { unlocked: ['door:a'], taken: [], emptied: ['box:b'], lit: [] },
    });
  });

  it('round-trips the story’s flags and the places found on the map', () => {
    const play = createPlayStores();
    play.flags.setState({ 'flag:payal.name': true, 'flag:night': 2, 'flag:who': 'Munni' });
    play.map.setState({ discovered: ['poi:dhaba', 'poi:bazaar'], here: 'poi:dhaba' });
    play.journal.setState({
      objectives: { 'objective:n1.midnight': 'done', 'objective:n1.riddle': 'active' },
      opened: ['objective:n1.midnight', 'objective:n1.riddle'],
      notes: ['note:n1.gate-chained'],
    });
    const slice = createNarrativeSlice(play.flags, play.map, play.journal);
    const data = slice.serialize();
    resetPlayStores(play);
    slice.deserialize(slice.schema.parse(data));
    expect(play.flags.getState()).toEqual({
      'flag:payal.name': true,
      'flag:night': 2,
      'flag:who': 'Munni',
    });
    expect(play.map.getState().discovered).toEqual(['poi:dhaba', 'poi:bazaar']);
    expect(play.journal.getState()).toEqual({
      objectives: { 'objective:n1.midnight': 'done', 'objective:n1.riddle': 'active' },
      opened: ['objective:n1.midnight', 'objective:n1.riddle'],
      notes: ['note:n1.gate-chained'],
    });
  });

  it('migrates a v1 narrative save to an empty diary (v2, P15.1)', () => {
    const play = createPlayStores();
    const slice = createNarrativeSlice(play.flags, play.map, play.journal);
    const v1 = { flags: { 'flag:item.payal-inscription': true }, discovered: ['poi:dhaba'] };
    const migrated = slice.migrations?.[1]?.(v1);
    const data = slice.schema.parse(migrated);
    expect(data).toEqual({ ...v1, objectives: {}, opened: [], notes: [] });
  });

  it('round-trips the once-only triggers fired (story, P15.2)', () => {
    const play = createPlayStores();
    play.story.setState({
      fired: ['trigger:n1.relay-gate', 'trigger:n1.ears-rule'],
      running: 'sequence:test.sample',
      chapter: 'n2',
    });
    const slice = createStorySlice(play.story);
    const data = slice.serialize();
    resetPlayStores(play);
    expect(play.story.getState().fired).toEqual([]);
    slice.deserialize(slice.schema.parse(data));
    expect(play.story.getState()).toEqual({
      fired: ['trigger:n1.relay-gate', 'trigger:n1.ears-rule'],
      running: 'sequence:test.sample',
      chapter: 'n2',
      card: null,
      ending: null,
      hint: null,
    });
  });

  it('round-trips the radio’s dial and cell; it loads off and lowered', () => {
    const radio = createRadioItemState(RADIO_ITEM_TUNING);
    Object.assign(radio, { freqKhz: 1179, charge: 0.3, on: true, raised: true });
    const data = createRadioSlice(radio).serialize();
    expect(data).toEqual({ freqKhz: 1179, charge: 0.3 });
    const fresh = createRadioItemState(RADIO_ITEM_TUNING);
    createRadioSlice(fresh).deserialize(data);
    expect(fresh).toMatchObject({ freqKhz: 1179, charge: 0.3, on: false, raised: false });
  });
});

describe('AI slice (v2: the player’s habits)', () => {
  it('round-trips what she has learned', () => {
    const habits = createPlayerHabits();
    recordHide(habits, 'almirah');
    recordFooled(habits, 'almirah');
    recordPass(habits, '4,-2', AI_TUNING.routes);
    habits.torchOnShare = 0.4;
    habits.torchTogglesPerMin = 1.5;
    const data = createAiSlice(habits, noRoster()).serialize();
    expect(data.habits).toMatchObject({
      hidesFooled: { almirah: 1 },
      hidesUsed: { almirah: 1 },
      routes: { '4,-2': 1 },
      torchOnShare: 0.4,
      torchTogglesPerMin: 1.5,
    });

    const fresh = createPlayerHabits();
    const slice = createAiSlice(fresh, noRoster());
    slice.deserialize(slice.schema.parse(structuredClone(data)));
    expect(fresh.hidesFooled).toEqual(habits.hidesFooled);
    expect(fresh.hidesUsed).toEqual(habits.hidesUsed);
    expect([...fresh.routes]).toEqual([['4,-2', 1]]);
    expect(fresh).toMatchObject({ torchOnShare: 0.4, torchTogglesPerMin: 1.5 });
  });

  it('keeps a new game’s habits empty and no creatures', () => {
    expect(roundTrip(createAiSlice(createPlayerHabits(), noRoster()))).toEqual({
      habits: emptyHabitsSave(),
      creatures: [],
    });
  });

  it('saves the creatures abroad and gives them back for the next mount (v3, P13.6)', () => {
    const port = { current: null as CreatureRuntime | null };
    const roster = createCreatureRoster(port);
    const chudail = {
      kind: 'chudail',
      mover: { x: 10, y: 2, z: -30, yawRad: Math.PI / 2 },
    };
    port.current = { list: () => [chudail] } as unknown as CreatureRuntime;
    const data = createAiSlice(createPlayerHabits(), roster).serialize();
    expect(data.creatures).toEqual([{ kind: 'chudail', pos: [10, 2, -30], yawDeg: 90 }]);
    const next = createCreatureRoster({ current: null });
    const slice = createAiSlice(createPlayerHabits(), next);
    slice.deserialize(slice.schema.parse(structuredClone(data)));
    expect(next.take()).toEqual([{ kind: 'chudail', pos: [10, 2, -30], yawDeg: 90 }]);
    expect(next.take()).toEqual([]);
  });

  it('migrates the v1 stub (P12.3: `{}`) and v2 (habits only) to v3', () => {
    const slice = createAiSlice(createPlayerHabits(), noRoster());
    expect(slice.version).toBe(3);
    expect(prepareSlice(slice, { v: 1, data: {} })).toEqual({
      ok: true,
      data: { habits: emptyHabitsSave(), creatures: [] },
    });
    expect(prepareSlice(slice, { v: 2, data: { habits: emptyHabitsSave() } })).toEqual({
      ok: true,
      data: { habits: emptyHabitsSave(), creatures: [] },
    });
  });

  it('rejects habits that are not numbers', () => {
    const slice = createAiSlice(createPlayerHabits(), noRoster());
    const bad = { habits: { ...emptyHabitsSave(), torchOnShare: 'often' } };
    expect(slice.schema.safeParse(bad).success).toBe(false);
  });
});

describe('a session’s slices', () => {
  function session(play = createPlayStores()) {
    const events = createGameEvents();
    const time = createGameTime({ events, startHhmm: '19:00' });
    const weather = createWeather({ events, time });
    const pose = createPlayerPose([0, 0, 0], 0);
    const torch = createFlashlight(FLASHLIGHT_TUNING);
    const radio = createRadioItemState(RADIO_ITEM_TUNING);
    const habits = createPlayerHabits();
    const manager = createGameSaveManager(createMemoryStorage(), { gameVersion: 'test' });
    const roster = noRoster();
    const fear = createFearState(FEAR_TUNING);
    const director = createDirector({ tuning: DIRECTOR_TUNING, scares: [], rand: () => 0.5 });
    registerGameSlices(manager, {
      time,
      weather,
      pose,
      torch,
      radio,
      play,
      habits,
      roster,
      fear,
      director,
    });
    return { manager, time, weather, pose, torch, radio, play, habits, fear, director };
  }

  it('registers every slice, the clock first and the weather after it', () => {
    expect(session().manager.slices()).toEqual([
      'clock',
      'weather',
      'player',
      'inventory',
      'world',
      'narrative',
      'story',
      'radio',
      'ai',
      'fear',
      'director',
    ]);
  });

  it('restores a whole session into a fresh one', () => {
    const a = session();
    a.time.setTimeOfDay(22 * 60 + 10);
    Object.assign(a.pose, { x: -820, y: 41, z: -705, yawRad: 1 });
    a.play.world.setState({
      unlocked: ['door:dhaba:back-room'],
      taken: [],
      emptied: [],
      lit: ['poi:sthaan-highway'],
    });
    a.play.inventory.setState(addItem(a.play.inventory.getState(), 'item:salt', 1).inv, true);
    recordFooled(a.habits, 'under-charpai');
    a.fear.bpm = 131;
    a.fear.aloneS = 200;
    a.fear.spike = 30;
    a.director.script('peak');
    a.director.step(
      {
        fear01: 0,
        hallucinationPerMin: 0,
        creatureM: Number.POSITIVE_INFINITY,
        chased: false,
        dark: false,
        safe: false,
        night: true,
        story: 0,
        blocked: false,
        mercy: false,
        deaths: 0,
        tags: new Set(),
        chudailAbroad: false,
        chudailM: Number.POSITIVE_INFINITY,
        navReady: false,
        bpm: 60,
        alone: true,
        pishachZone: false,
        packAbroad: false,
        chudailZone: true,
      },
      42,
      [],
    );
    const file = a.manager.capture('slot-1', { meta: { chapter: 1 } });

    const b = session();
    const result = b.manager.apply(structuredClone(file));
    expect(result).toMatchObject({ kind: 'loaded', skipped: [], missing: [] });
    expect(b.time.clock.minutes).toBe(a.time.clock.minutes);
    expect([b.pose.x, b.pose.y, b.pose.z]).toEqual([-820, 41, -705]);
    expect(b.play.world.getState().unlocked).toEqual(['door:dhaba:back-room']);
    expect(b.play.inventory.getState()).toEqual(a.play.inventory.getState());
    expect(b.habits.hidesFooled['under-charpai']).toBe(1);
    // The heart and the alone time; a spike doesn't outlive the load.
    expect(b.fear).toMatchObject({ bpm: 131, target: 131, aloneS: 200, spike: 0 });
    expect(b.director.view).toMatchObject({ clockS: 42, pacing: 'peak', sinceLoadS: 0 });
  });

  it('loads a save from before the habits (AI v1) with nothing learned', () => {
    const a = session();
    a.time.setTimeOfDay(21 * 60);
    recordFooled(a.habits, 'woodpile');
    const saved = structuredClone(a.manager.capture('slot-1', { meta: {} }));
    const file = { ...saved, slices: { ...saved.slices, ai: { v: 1, data: {} } } };
    const b = session();
    b.habits.hidesUsed.almirah = 5;
    expect(b.manager.apply(file)).toMatchObject({ kind: 'loaded', skipped: [], missing: [] });
    expect(b.habits.hidesFooled.woodpile).toBe(0);
    expect(b.habits.hidesUsed.almirah).toBe(0);
    expect(b.time.clock.minutes).toBe(a.time.clock.minutes);
  });

  it('refuses a save whose story progress fails, rather than loading a fresh night (P18.6)', () => {
    const a = session();
    a.time.setTimeOfDay(21 * 60);
    const saved = structuredClone(a.manager.capture('slot-1', { meta: {} }));
    for (const key of ['narrative', 'story', 'inventory', 'world']) {
      const file = { ...saved, slices: { ...saved.slices, [key]: { v: 1, data: { broken: 1 } } } };
      expect(session().manager.apply(file).kind, key).toBe('failed');
    }
  });

  it('puts the play stores back to a new game’s', () => {
    const play = createPlayStores();
    const fresh = createPlayStores();
    play.flags.setState({ x: true });
    play.world.setState({ unlocked: ['door:a'], taken: [], emptied: [], lit: ['poi:x'] });
    play.inventory.setState(addItem(play.inventory.getState(), 'item:nail', 2).inv, true);
    resetPlayStores(play);
    expect(play.flags.getState()).toEqual({});
    expect(play.world.getState()).toEqual(fresh.world.getState());
    expect(play.inventory.getState()).toEqual(fresh.inventory.getState());
  });
});
