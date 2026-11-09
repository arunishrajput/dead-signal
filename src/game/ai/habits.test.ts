import type { AiTuning } from '@content/tuning/ai';
import { AI_TUNING } from '@content/tuning/ai';
import { createScheduler } from '@engine/core/scheduler';
import { createGameEvents } from '@game/events';
import { createPlayerPose } from '@game/player/pose';
import { describe, expect, it } from 'vitest';
import {
  AiHabitsSaveSchema,
  checkChance,
  createPlayerHabits,
  decayRoutes,
  emptyHabitsSave,
  HIDE_KINDS,
  habitsFromSave,
  habitsToSave,
  recordFooled,
  recordHide,
  recordPass,
  recordToggle,
  routeCell,
  routeHabit,
  routeKey,
  sampleTorch,
} from './habits';
import { createHabitsSystem, registerHabits } from './habits.system';

const ROUTES: AiTuning['routes'] = {
  cellM: 10,
  decayPerMin: 0.02,
  sampleHz: 2,
  maxCells: 4,
  habitPasses: 3,
  pruneBelow: 0.05,
};

describe('hiding and learning (GDD §8.1)', () => {
  it('knows the four hide spot kinds', () => {
    expect([...HIDE_KINDS].sort()).toEqual(['almirah', 'under-charpai', 'water-tank', 'woodpile']);
  });

  it('counts hides and fooled hides per kind', () => {
    const h = createPlayerHabits();
    recordHide(h, 'almirah');
    recordHide(h, 'almirah');
    recordFooled(h, 'almirah');
    recordHide(h, 'woodpile');
    expect(h.hidesUsed).toEqual({ almirah: 2, 'under-charpai': 0, 'water-tank': 0, woodpile: 1 });
    expect(h.hidesFooled).toEqual({
      almirah: 1,
      'under-charpai': 0,
      'water-tank': 0,
      woodpile: 0,
    });
  });

  it('checks an unseen spot at the base chance before learning, +20 % per fooled hide, capped at 80 %', () => {
    const h = createPlayerHabits();
    const t = AI_TUNING.learning;
    expect(t).toMatchObject({ step: 0.2, cap: 0.8 });
    const chances = [checkChance(h, 'almirah', t)];
    for (let i = 0; i < 5; i++) {
      recordFooled(h, 'almirah');
      chances.push(checkChance(h, 'almirah', t));
    }
    expect(chances.map((c) => Math.round(c * 100))).toEqual([20, 40, 60, 80, 80, 80]);
    // Learning is per kind: the charpai is still at the base.
    expect(checkChance(h, 'under-charpai', t)).toBeCloseTo(t.base, 9);
  });

  it('caps whatever the base and step', () => {
    const h = createPlayerHabits();
    recordFooled(h, 'water-tank');
    expect(checkChance(h, 'water-tank', { base: 0.5, step: 0.5, cap: 0.8 })).toBe(0.8);
    expect(checkChance(h, 'woodpile', { base: 0, step: 0.2, cap: 0.8 })).toBe(0);
  });
});

describe('routes', () => {
  it('maps a position to a cell key', () => {
    expect(routeCell(25, 10)).toBe(2);
    expect(routeCell(-0.5, 10)).toBe(-1);
    expect(routeKey(2, -1)).toBe('2,-1');
  });

  it('grows more habitual with every pass: n / (n + habitPasses)', () => {
    const h = createPlayerHabits();
    expect(routeHabit(h, 15, 15, ROUTES)).toBe(0);
    recordPass(h, routeKey(1, 1), ROUTES);
    expect(routeHabit(h, 15, 15, ROUTES)).toBeCloseTo(0.25, 9);
    recordPass(h, routeKey(1, 1), ROUTES);
    recordPass(h, routeKey(1, 1), ROUTES);
    expect(routeHabit(h, 15, 15, ROUTES)).toBeCloseTo(0.5, 9);
    for (let i = 0; i < 6; i++) recordPass(h, routeKey(1, 1), ROUTES);
    expect(routeHabit(h, 19.9, 10, ROUTES)).toBeCloseTo(0.75, 9);
    // The next cell over knows nothing.
    expect(routeHabit(h, 20, 15, ROUTES)).toBe(0);
  });

  it('decays as e^(−decayPerMin × minutes) and forgets faint cells', () => {
    const h = createPlayerHabits();
    for (let i = 0; i < 4; i++) recordPass(h, 'a', ROUTES);
    recordPass(h, 'b', ROUTES);
    // Half-life ln 2 / 0.02 ≈ 34.66 min.
    const halfLifeS = (Math.LN2 / ROUTES.decayPerMin) * 60;
    decayRoutes(h, halfLifeS, ROUTES);
    expect(h.routes.get('a')).toBeCloseTo(2, 6);
    expect(h.routes.get('b')).toBeCloseTo(0.5, 6);
    // In small steps it comes to the same.
    const g = createPlayerHabits();
    for (let i = 0; i < 4; i++) recordPass(g, 'a', ROUTES);
    for (let i = 0; i < 100; i++) decayRoutes(g, halfLifeS / 100, ROUTES);
    expect(g.routes.get('a')).toBeCloseTo(2, 6);
    // b (1 pass) falls below 0.05 after ~4.3 half-lives: forgotten.
    decayRoutes(h, halfLifeS * 4, ROUTES);
    expect(h.routes.has('b')).toBe(false);
    expect(h.routes.get('a')).toBeCloseTo(0.125, 6);
  });

  it('stays sparse: a new cell beyond maxCells evicts the faintest', () => {
    const h = createPlayerHabits();
    const passes = { a: 5, b: 1, c: 3, d: 2 };
    for (const [key, n] of Object.entries(passes)) {
      for (let i = 0; i < n; i++) recordPass(h, key, ROUTES);
    }
    expect(h.routes.size).toBe(4);
    recordPass(h, 'e', ROUTES);
    expect(h.routes.size).toBe(4);
    expect([...h.routes.keys()].sort()).toEqual(['a', 'c', 'd', 'e']);
    // Passing an existing cell evicts nothing.
    recordPass(h, 'a', ROUTES);
    expect(h.routes.size).toBe(4);
  });
});

describe('the torch', () => {
  const T = { emaS: 120 };

  it('tracks the share of time the torch is on as an EMA', () => {
    const h = createPlayerHabits();
    for (let i = 0; i < 2400; i++) sampleTorch(h, true, 0.5, T);
    expect(h.torchOnShare).toBeGreaterThan(0.99);
    // Off for one time constant: back to 1/e.
    for (let i = 0; i < 240; i++) sampleTorch(h, false, 0.5, T);
    expect(h.torchOnShare).toBeCloseTo(Math.exp(-1), 2);
  });

  it('is frame-rate independent', () => {
    const a = createPlayerHabits();
    const b = createPlayerHabits();
    for (let i = 0; i < 10; i++) sampleTorch(a, true, 6, T);
    for (let i = 0; i < 600; i++) sampleTorch(b, true, 0.1, T);
    expect(a.torchOnShare).toBeCloseTo(b.torchOnShare, 9);
  });

  it('settles the toggle rate at the player’s toggles a minute', () => {
    const h = createPlayerHabits();
    // Six toggles a minute (one every 10 s) for 20 minutes.
    for (let s = 0; s < 1200; s += 10) {
      recordToggle(h, T);
      sampleTorch(h, false, 10, T);
    }
    expect(h.torchTogglesPerMin).toBeGreaterThan(5.5);
    expect(h.torchTogglesPerMin).toBeLessThan(6.5);
    // Leaving it alone, the rate fades.
    for (let i = 0; i < 60; i++) sampleTorch(h, false, 10, T);
    expect(h.torchTogglesPerMin).toBeLessThan(0.1);
  });
});

describe('saving the habits', () => {
  it('round-trips through the save schema', () => {
    const h = createPlayerHabits();
    recordHide(h, 'almirah');
    recordFooled(h, 'almirah');
    recordHide(h, 'water-tank');
    recordPass(h, routeKey(3, -7), ROUTES);
    recordPass(h, routeKey(3, -7), ROUTES);
    recordPass(h, routeKey(-1, 0), ROUTES);
    h.torchOnShare = 0.6125;
    h.torchTogglesPerMin = 2.5;
    const saved = AiHabitsSaveSchema.parse(structuredClone(habitsToSave(h)));
    const back = createPlayerHabits();
    habitsFromSave(back, saved);
    expect(back.hidesFooled).toEqual(h.hidesFooled);
    expect(back.hidesUsed).toEqual(h.hidesUsed);
    expect([...back.routes]).toEqual([...h.routes]);
    expect(back.torchOnShare).toBeCloseTo(0.6125, 3);
    expect(back.torchTogglesPerMin).toBe(2.5);
  });

  it('applies a save in place, forgetting what was there', () => {
    const h = createPlayerHabits();
    const routes = h.routes;
    recordPass(h, 'x', ROUTES);
    recordFooled(h, 'woodpile');
    habitsFromSave(h, emptyHabitsSave());
    expect(h.routes).toBe(routes);
    expect(h.routes.size).toBe(0);
    expect(h.hidesFooled.woodpile).toBe(0);
  });

  it('reads a save missing a hide kind as 0', () => {
    const saved = AiHabitsSaveSchema.parse({
      ...emptyHabitsSave(),
      hidesUsed: { almirah: 3 },
      hidesFooled: {},
    });
    const h = createPlayerHabits();
    habitsFromSave(h, saved);
    expect(h.hidesUsed).toEqual({ almirah: 3, 'under-charpai': 0, 'water-tank': 0, woodpile: 0 });
  });

  it('rejects bad data', () => {
    const ok = emptyHabitsSave();
    expect(AiHabitsSaveSchema.safeParse({ ...ok, torchOnShare: 2 }).success).toBe(false);
    expect(AiHabitsSaveSchema.safeParse({ ...ok, routes: { nowhere: 1 } }).success).toBe(false);
    expect(AiHabitsSaveSchema.safeParse({ ...ok, routes: { '1,2': -1 } }).success).toBe(false);
    expect(AiHabitsSaveSchema.safeParse({ ...ok, hidesUsed: { almirah: 1.5 } }).success).toBe(
      false,
    );
  });
});

// --- the tracker system (habits.system.ts) ---------------------------------------------------

const FRAME_S = 1 / 60;

function setup(torch?: { on: boolean }) {
  const scheduler = createScheduler();
  const events = createGameEvents();
  const habits = createPlayerHabits();
  const pose = createPlayerPose([5, 0, 5], 0);
  const remove = scheduler.register(
    createHabitsSystem({ habits, pose, events, tuning: AI_TUNING, ...(torch ? { torch } : {}) }),
  );
  const run = (seconds: number): void => {
    for (let i = 0; i < Math.round(seconds / FRAME_S); i++) scheduler.frame(FRAME_S);
  };
  return { scheduler, events, habits, pose, remove, run };
}

describe('the habits tracker', () => {
  it('runs in the update phase at the routes’ sample rate', () => {
    const system = createHabitsSystem({
      habits: createPlayerHabits(),
      pose: createPlayerPose(),
      events: createGameEvents(),
      tuning: AI_TUNING,
    });
    expect(system.phase).toBe('update');
    expect(system.tickHz).toBe(AI_TUNING.routes.sampleHz);
  });

  it('counts a pass each time the player enters another cell, not the spawn', () => {
    const { habits, pose, run } = setup();
    run(1);
    // Standing at the spawn is not a pass.
    expect(habits.routes.size).toBe(0);
    // 12 m cells: (25, 5) is cell 2,0.
    pose.x = 25;
    run(1);
    expect([...habits.routes.keys()]).toEqual(['2,0']);
    // Standing still adds nothing.
    run(5);
    expect(habits.routes.get('2,0')).toBeCloseTo(1, 2);
    pose.x = 5;
    run(1);
    pose.x = 25;
    run(1);
    pose.x = 5;
    run(1);
    pose.x = 25;
    run(1);
    expect(habits.routes.get('2,0')).toBeCloseTo(3, 1);
    expect(habits.routes.get('0,0')).toBeCloseTo(2, 1);
    expect(routeHabit(habits, 25, 5, AI_TUNING.routes)).toBeCloseTo(0.5, 1);
  });

  it('lets routes fade over minutes of play', () => {
    const { habits, pose, run } = setup();
    run(1);
    pose.z = -30;
    run(1);
    const before = habits.routes.get('0,-3') ?? 0;
    expect(before).toBeCloseTo(1, 2);
    run(60);
    expect(habits.routes.get('0,-3')).toBeCloseTo(before * Math.exp(-0.02), 2);
  });

  it('follows the torch from its toggles and counts them', () => {
    const { habits, events, run } = setup();
    run(10);
    expect(habits.torchOnShare).toBe(0);
    events.emit('flashlight:toggled', { on: true });
    expect(habits.torchTogglesPerMin).toBeCloseTo(60 / AI_TUNING.torch.emaS, 6);
    // One time constant on: 1 − 1/e.
    run(AI_TUNING.torch.emaS);
    expect(habits.torchOnShare).toBeCloseTo(1 - Math.exp(-1), 1);
    events.emit('flashlight:toggled', { on: false });
    const share = habits.torchOnShare;
    run(30);
    expect(habits.torchOnShare).toBeLessThan(share);
  });

  it('reads a torch it is given (a loaded game starts with it lit)', () => {
    const torch = { on: true };
    const { habits, run } = setup(torch);
    run(60);
    expect(habits.torchOnShare).toBeGreaterThan(0.3);
    expect(habits.torchTogglesPerMin).toBe(0);
    torch.on = false;
    const share = habits.torchOnShare;
    run(10);
    expect(habits.torchOnShare).toBeLessThan(share);
  });

  it('stops while the game is paused', () => {
    const { scheduler, habits, events, run } = setup();
    events.emit('flashlight:toggled', { on: true });
    run(5);
    const share = habits.torchOnShare;
    scheduler.paused = true;
    run(30);
    expect(habits.torchOnShare).toBe(share);
  });

  it('unsubscribes from the torch on dispose', () => {
    const { events, remove } = setup();
    expect(events.listenerCount('flashlight:toggled')).toBe(1);
    remove();
    expect(events.listenerCount('flashlight:toggled')).toBe(0);
  });

  it('registers the tracker and removes it again', () => {
    const scheduler = createScheduler();
    const events = createGameEvents();
    const remove = registerHabits(scheduler, {
      habits: createPlayerHabits(),
      pose: createPlayerPose(),
      events,
      tuning: AI_TUNING,
    });
    expect(scheduler.systems().map((s) => s.id)).toContain('ai.habits');
    remove();
    expect(scheduler.systems().map((s) => s.id)).not.toContain('ai.habits');
    expect(events.listenerCount('flashlight:toggled')).toBe(0);
  });
});
