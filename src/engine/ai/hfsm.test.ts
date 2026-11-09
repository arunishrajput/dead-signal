import { describe, expect, it } from 'vitest';
import type { StateDef, TransitionDef } from './hfsm';
import { createHfsm } from './hfsm';

// A toy creature: a guard dog. `alert` is a composite of `investigate` and `chase`; anything flees
// from a thrown stone ('*' → flee).
type DogState = 'idle' | 'patrol' | 'alert' | 'investigate' | 'chase' | 'flee';
type Dog = {
  bored: boolean;
  heard: boolean;
  sees: boolean;
  lost: boolean;
  calm: boolean;
  stone: boolean;
  safe: boolean;
  log: string[];
};

const dog = (): Dog => ({
  bored: false,
  heard: false,
  sees: false,
  lost: false,
  calm: false,
  stone: false,
  safe: false,
  log: [],
});

const state = (
  id: DogState,
  extra: Partial<StateDef<DogState, Dog>> = {},
): StateDef<DogState, Dog> => ({
  id,
  enter: (ctx, from) => ctx.log.push(`enter ${id} from ${from}`),
  exit: (ctx, to) => ctx.log.push(`exit ${id} to ${to}`),
  update: (ctx) => ctx.log.push(`update ${id}`),
  ...extra,
});

const DOG_STATES: readonly StateDef<DogState, Dog>[] = [
  state('idle'),
  state('patrol'),
  state('alert', { initial: 'investigate', label: 'hunt' }),
  state('investigate', { parent: 'alert' }),
  state('chase', { parent: 'alert' }),
  state('flee'),
];

const DOG_TRANSITIONS: readonly TransitionDef<DogState, Dog>[] = [
  { from: 'idle', to: 'patrol', when: (c) => c.bored },
  { from: 'patrol', to: 'alert', when: (c) => c.heard, reason: 'heard a noise' },
  { from: 'alert', to: 'idle', when: (c) => c.calm, reason: 'calmed down' },
  { from: 'investigate', to: 'chase', when: (c) => c.sees, reason: 'saw the target' },
  { from: 'chase', to: 'investigate', when: (c) => c.lost, reason: 'lost the target' },
  { from: 'flee', to: 'idle', when: (c) => c.safe },
  { from: '*', to: 'flee', when: (c) => c.stone, reason: 'hit by a stone' },
];

const makeDog = (
  options: { initial?: DogState; historySize?: number; maxTransitionsPerTick?: number } = {},
) =>
  createHfsm<DogState, Dog>({
    states: DOG_STATES,
    transitions: DOG_TRANSITIONS,
    initial: options.initial ?? 'idle',
    ...(options.historySize === undefined ? {} : { historySize: options.historySize }),
    ...(options.maxTransitionsPerTick === undefined
      ? {}
      : { maxTransitionsPerTick: options.maxTransitionsPerTick }),
  });

/** A dog driven into alert/chase (the log cleared). */
const chasing = () => {
  const fsm = makeDog();
  const ctx = dog();
  fsm.go('chase', ctx, 'test setup');
  ctx.log.length = 0;
  return { fsm, ctx };
};

describe('hfsm: start and clock', () => {
  it('reads as the initial leaf before any hook runs, and enters it on the first tick', () => {
    const fsm = makeDog();
    const ctx = dog();
    expect(fsm.state).toBe('idle');
    expect(fsm.is('idle')).toBe(true);
    expect(ctx.log).toEqual([]);
    fsm.tick(ctx, 0.1);
    expect(ctx.log).toEqual(['enter idle from null', 'update idle']);
  });

  it('enters a composite initial state down its initial chain', () => {
    const fsm = makeDog({ initial: 'alert' });
    const ctx = dog();
    expect(fsm.state).toBe('investigate');
    fsm.tick(ctx, 0.1);
    expect(ctx.log).toEqual([
      'enter alert from null',
      'enter investigate from null',
      'update alert',
      'update investigate',
    ]);
  });

  it('keeps time as the sum of the dt it was ticked with', () => {
    const fsm = makeDog();
    const ctx = dog();
    for (let i = 0; i < 8; i++) fsm.tick(ctx, 0.125);
    expect(fsm.nowS).toBeCloseTo(1, 12);
    expect(fsm.timeIn()).toBeCloseTo(1, 12);
  });
});

describe('hfsm: transitions', () => {
  it('exits innermost first to the common ancestor, then enters down to the initial leaf', () => {
    const fsm = makeDog();
    const ctx = dog();
    ctx.bored = true;
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('patrol');
    ctx.bored = false;
    ctx.heard = true;
    ctx.log.length = 0;
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('investigate');
    expect(ctx.log).toEqual([
      'exit patrol to alert',
      'enter alert from patrol',
      'enter investigate from patrol',
      'update alert',
      'update investigate',
    ]);

    ctx.heard = false;
    ctx.calm = true;
    ctx.log.length = 0;
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('idle');
    expect(ctx.log).toEqual([
      'exit investigate to idle',
      'exit alert to idle',
      'enter idle from investigate',
      'update idle',
    ]);
  });

  it('moves between siblings without leaving their parent', () => {
    const fsm = makeDog({ initial: 'alert' });
    const ctx = dog();
    fsm.tick(ctx, 0.1);
    ctx.sees = true;
    ctx.log.length = 0;
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('chase');
    expect(ctx.log).toEqual([
      'exit investigate to chase',
      'enter chase from investigate',
      'update alert',
      'update chase',
    ]);
  });

  it('answers is() for the leaf and its ancestors only', () => {
    const { fsm } = chasing();
    expect(fsm.is('chase')).toBe(true);
    expect(fsm.is('alert')).toBe(true);
    expect(fsm.is('investigate')).toBe(false);
    expect(fsm.is('idle')).toBe(false);
  });

  it("evaluates '*' transitions first", () => {
    const fsm = makeDog({ initial: 'alert' });
    const ctx = dog();
    ctx.sees = true;
    ctx.calm = true;
    ctx.stone = true;
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('flee');
    expect(fsm.history().at(-1)?.reason).toBe('hit by a stone');
  });

  it("skips a '*' transition while its target is active (no re-entering every tick)", () => {
    const fsm = makeDog();
    const ctx = dog();
    ctx.stone = true;
    for (let i = 0; i < 10; i++) fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('flee');
    expect(ctx.log.filter((l) => l.startsWith('enter flee'))).toHaveLength(1);
    expect(fsm.timeIn()).toBeCloseTo(0.9, 9); // entered on the first tick, at 0.1 s
  });

  it('evaluates outer states before inner ones', () => {
    const fsm = makeDog({ initial: 'alert' });
    const ctx = dog();
    fsm.tick(ctx, 0.1);
    ctx.sees = true; // investigate → chase (inner)
    ctx.calm = true; // alert → idle (outer): wins
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('idle');
    expect(fsm.history().at(-1)).toMatchObject({ from: 'investigate', to: 'idle' });
  });

  it('evaluates in definition order within one source, and the first passing guard wins', () => {
    type S = 'a' | 'b' | 'c';
    const fsm = createHfsm<S, null>({
      states: [{ id: 'a' }, { id: 'b' }, { id: 'c' }],
      transitions: [
        { from: 'a', to: 'c', when: () => true },
        { from: 'a', to: 'b', when: () => true },
      ],
      initial: 'a',
      maxTransitionsPerTick: 1,
    });
    fsm.tick(null, 0.1);
    expect(fsm.state).toBe('c');
  });

  it('chains transitions within a tick, then updates only the final configuration', () => {
    const fsm = makeDog();
    const ctx = dog();
    ctx.bored = true;
    ctx.heard = true;
    ctx.sees = true;
    fsm.tick(ctx, 0.1);
    expect(fsm.state).toBe('chase');
    expect(ctx.log.filter((l) => l.startsWith('update'))).toEqual(['update alert', 'update chase']);
    expect(fsm.history().map((e) => `${e.from}>${e.to}`)).toEqual([
      'idle>patrol',
      'patrol>investigate',
      'investigate>chase',
    ]);
  });

  it('stops a ping-pong pair at the per-tick cap', () => {
    type S = 'ping' | 'pong';
    const make = (cap?: number) =>
      createHfsm<S, null>({
        states: [{ id: 'ping' }, { id: 'pong' }],
        transitions: [
          { from: 'ping', to: 'pong', when: () => true },
          { from: 'pong', to: 'ping', when: () => true },
        ],
        initial: 'ping',
        ...(cap === undefined ? {} : { maxTransitionsPerTick: cap }),
      });
    const capped = make(3);
    capped.tick(null, 0.1);
    expect(capped.history()).toHaveLength(3);
    expect(capped.state).toBe('pong');
    const byDefault = make();
    byDefault.tick(null, 0.1);
    expect(byDefault.history()).toHaveLength(4);
    expect(byDefault.state).toBe('ping');
  });
});

describe('hfsm: forced transitions', () => {
  it('go() enters a nested target directly, skipping the initial sibling', () => {
    const fsm = makeDog();
    const ctx = dog();
    fsm.tick(ctx, 0.1);
    ctx.log.length = 0;
    fsm.go('chase', ctx, 'smelled blood');
    expect(fsm.state).toBe('chase');
    expect(ctx.log).toEqual([
      'exit idle to chase',
      'enter alert from idle',
      'enter chase from idle',
    ]);
    expect(fsm.history().at(-1)).toMatchObject({
      from: 'idle',
      to: 'chase',
      reason: 'smelled blood',
    });
  });

  it('go() before the first tick enters the initial state first', () => {
    const fsm = makeDog();
    const ctx = dog();
    fsm.go('flee', ctx, 'dawn');
    expect(ctx.log).toEqual(['enter idle from null', 'exit idle to flee', 'enter flee from idle']);
  });

  it('go() out of a composite exits through it', () => {
    const { fsm, ctx } = chasing();
    fsm.go('flee', ctx, 'iron');
    expect(ctx.log).toEqual(['exit chase to flee', 'exit alert to flee', 'enter flee from chase']);
  });

  it('a transition to the active leaf exits and re-enters it', () => {
    const { fsm, ctx } = chasing();
    fsm.tick(ctx, 0.5);
    ctx.log.length = 0;
    fsm.go('chase', ctx, 'lunge');
    expect(ctx.log).toEqual(['exit chase to chase', 'enter chase from chase']);
    expect(fsm.timeIn()).toBe(0);
    expect(fsm.timeIn('alert')).toBeCloseTo(0.5, 12);
  });

  it('a transition to an active ancestor keeps it and re-enters its initial chain', () => {
    const { fsm, ctx } = chasing();
    fsm.tick(ctx, 0.5);
    ctx.log.length = 0;
    fsm.go('alert', ctx, 'start over');
    expect(fsm.state).toBe('investigate');
    expect(ctx.log).toEqual(['exit chase to alert', 'enter investigate from chase']);
    expect(fsm.timeIn('alert')).toBeCloseTo(0.5, 12);
    expect(fsm.timeIn()).toBe(0);
  });

  it('throws for an unknown state', () => {
    const fsm = makeDog();
    expect(() => fsm.go('nope' as DogState, dog(), 'x')).toThrow(/unknown state 'nope'/);
  });
});

describe('hfsm: time, labels, history, reset', () => {
  it('measures time in the leaf and in an active ancestor; 0 for an inactive state', () => {
    const fsm = makeDog({ initial: 'alert' });
    const ctx = dog();
    for (let i = 0; i < 4; i++) fsm.tick(ctx, 0.25);
    ctx.sees = true;
    fsm.tick(ctx, 0.25);
    ctx.sees = false;
    expect(fsm.timeIn()).toBe(0);
    fsm.tick(ctx, 0.25);
    fsm.tick(ctx, 0.25);
    expect(fsm.timeIn()).toBeCloseTo(0.5, 12);
    expect(fsm.timeIn('chase')).toBeCloseTo(0.5, 12);
    expect(fsm.timeIn('alert')).toBeCloseTo(1.75, 12);
    expect(fsm.timeIn('investigate')).toBe(0);
    expect(fsm.timeIn('idle')).toBe(0);
  });

  it('labels the path from the top-level state, built once (no string building per tick)', () => {
    let labelReads = 0;
    const states = DOG_STATES.map((s) =>
      s.id === 'alert'
        ? {
            ...s,
            get label() {
              labelReads++;
              return 'hunt';
            },
          }
        : s,
    );
    const fsm = createHfsm<DogState, Dog>({
      states,
      transitions: DOG_TRANSITIONS,
      initial: 'alert',
    });
    const readsAtCreation = labelReads;
    expect(fsm.label()).toBe('hunt/investigate');
    const ctx = dog();
    for (let i = 0; i < 50; i++) {
      ctx.sees = i % 2 === 0;
      ctx.lost = i % 2 === 1;
      fsm.tick(ctx, 0.1);
      expect(fsm.label()).toBe(i % 2 === 0 ? 'hunt/chase' : 'hunt/investigate');
    }
    fsm.go('idle', ctx, 'x');
    expect(fsm.label()).toBe('idle');
    expect(labelReads).toBe(readsAtCreation);
  });

  it('keeps the newest history entries in a ring, newest last', () => {
    const fsm = makeDog({ initial: 'alert', historySize: 3 });
    const ctx = dog();
    for (let i = 0; i < 5; i++) {
      ctx.sees = i % 2 === 0;
      ctx.lost = i % 2 === 1;
      fsm.tick(ctx, 1);
    }
    const h = fsm.history();
    expect(h).toHaveLength(3);
    expect(h.map((e) => e.atS)).toEqual([3, 4, 5]);
    expect(h.map((e) => e.reason)).toEqual(['saw the target', 'lost the target', 'saw the target']);
    expect(h[2]).toEqual({ from: 'investigate', to: 'chase', atS: 5, reason: 'saw the target' });
  });

  it("defaults a transition's reason to its from → to, and keeps no history at size 0", () => {
    const fsm = makeDog();
    const ctx = dog();
    ctx.bored = true;
    fsm.tick(ctx, 0.1);
    expect(fsm.history()).toEqual([
      { from: 'idle', to: 'patrol', atS: expect.closeTo(0.1, 12), reason: 'idle → patrol' },
    ]);
    const none = makeDog({ historySize: 0 });
    none.tick(ctx, 0.1);
    expect(none.state).toBe('patrol');
    expect(none.history()).toEqual([]);
  });

  it('reset exits everything innermost first and enters the initial path', () => {
    const { fsm, ctx } = chasing();
    fsm.reset(ctx);
    expect(fsm.state).toBe('idle');
    expect(ctx.log).toEqual(['exit chase to idle', 'exit alert to idle', 'enter idle from null']);
    expect(fsm.history().at(-1)).toMatchObject({ from: 'chase', to: 'idle', reason: 'reset' });
  });
});

describe('hfsm: definition errors', () => {
  type S = 'a' | 'b' | 'c';
  const build = (states: StateDef<S, null>[], extra: Partial<TransitionDef<S, null>>[] = []) =>
    createHfsm<S, null>({
      states,
      transitions: extra.map((t) => ({ from: 'a', to: 'a', when: () => false, ...t })),
      initial: 'a',
    });

  it('rejects an unknown parent', () => {
    expect(() => build([{ id: 'a' }, { id: 'b', parent: 'zz' as S }])).toThrow(/unknown state/);
  });

  it('rejects a composite without an initial child', () => {
    expect(() => build([{ id: 'a' }, { id: 'b', parent: 'a' }])).toThrow(/needs an initial/);
  });

  it("rejects an initial that isn't a direct child", () => {
    expect(() =>
      build([
        { id: 'a', initial: 'c' },
        { id: 'b', parent: 'a', initial: 'c' },
        { id: 'c', parent: 'b' },
      ]),
    ).toThrow(/not a child of 'a'/);
    expect(() => build([{ id: 'a', initial: 'b' }, { id: 'b' }])).toThrow(/not a child/);
  });

  it('rejects parent cycles, including a self-parent', () => {
    expect(() =>
      build([
        { id: 'a', parent: 'b', initial: 'b' },
        { id: 'b', parent: 'a', initial: 'a' },
      ]),
    ).toThrow(/cycle/);
    expect(() => build([{ id: 'a', parent: 'a', initial: 'a' }])).toThrow(/cycle/);
  });

  it('rejects duplicate ids, unknown transition states and an unknown machine initial', () => {
    expect(() => build([{ id: 'a' }, { id: 'a' }])).toThrow(/duplicate/);
    expect(() => build([{ id: 'a' }], [{ to: 'zz' as S }])).toThrow(/'to'/);
    expect(() => build([{ id: 'a' }], [{ from: 'zz' as S }])).toThrow(/'from'/);
    expect(() =>
      createHfsm<S, null>({ states: [{ id: 'a' }], transitions: [], initial: 'b' }),
    ).toThrow(/machine initial/);
    expect(() => createHfsm<S, null>({ states: [], transitions: [], initial: 'a' })).toThrow();
    expect(() =>
      createHfsm<S, null>({
        states: [{ id: 'a' }],
        transitions: [],
        initial: 'a',
        maxTransitionsPerTick: 0,
      }),
    ).toThrow(/maxTransitionsPerTick/);
  });
});
