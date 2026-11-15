import { FLAG_DEFS, isFlagKey } from '@content/narrative/flags';
import { NOTES } from '@content/narrative/notes';
import { OBJECTIVES } from '@content/narrative/objectives';
import type { Condition, ObjectiveDef } from '@content/schemas/narrative.schema';
import { FlagKeySchema, ObjectivesSchema } from '@content/schemas/narrative.schema';
import { en } from '@content/strings/en';
import { TALES } from '@content/tales/tales';
import { describe, expect, it } from 'vitest';
import type { StoryContext } from './conditions';
import { conditionFlags, evalCondition, inTimeWindow } from './conditions';
import { STORY_EVENTS } from './narrative';
import { evaluateObjectives } from './objectives';

type Ctx = Omit<StoryContext, 'objective'>;

const ctxOf = (flags: Record<string, boolean | number | string> = {}, extra: Partial<Ctx> = {}) =>
  ({
    flag: (k: string) => flags[k],
    carried: () => false,
    tales: 0,
    night: 1,
    minuteOfDay: 20 * 60,
    chapter: 'n1',
    ...extra,
  }) satisfies Ctx;

const graph = (list: readonly unknown[]): readonly ObjectiveDef[] => ObjectivesSchema.parse(list);

describe('conditions', () => {
  const ctx: StoryContext = {
    ...ctxOf({ 'flag:a.b': true, 'flag:a.n': 3, 'flag:a.s': 'meri' }, { tales: 7, night: 2 }),
    carried: (id) => id === 'item:radio',
    objective: (id) => (id === 'objective:a.done' ? 'done' : 'locked'),
  };
  const ok = (c: Condition) => evalCondition(c, ctx);

  it('reads flags as truthy or equal to `is`', () => {
    expect(ok({ flag: 'flag:a.b' })).toBe(true);
    expect(ok({ flag: 'flag:a.missing' })).toBe(false);
    expect(ok({ flag: 'flag:a.n', is: 3 })).toBe(true);
    expect(ok({ flag: 'flag:a.s', is: 'uski' })).toBe(false);
  });

  it('reads items, tales, nights, objectives and the chapter', () => {
    expect(ok({ item: 'item:radio' })).toBe(true);
    expect(ok({ item: 'item:salt' })).toBe(false);
    expect(ok({ tales: { min: 7 } })).toBe(true);
    expect(ok({ tales: { min: 8 } })).toBe(false);
    expect(ok({ night: { min: 2, max: 3 } })).toBe(true);
    expect(ok({ night: { max: 1 } })).toBe(false);
    expect(ok({ objective: 'objective:a.done', is: 'done' })).toBe(true);
    expect(ok({ objective: 'objective:a.other', is: 'active' })).toBe(false);
    expect(ok({ chapter: 'n1' })).toBe(true);
  });

  it('combines with all, any and not', () => {
    expect(ok({ all: [{ flag: 'flag:a.b' }, { tales: { min: 1 } }] })).toBe(true);
    expect(ok({ all: [{ flag: 'flag:a.b' }, { tales: { min: 9 } }] })).toBe(false);
    expect(ok({ any: [{ flag: 'flag:a.x' }, { item: 'item:radio' }] })).toBe(true);
    expect(ok({ not: { flag: 'flag:a.b' } })).toBe(false);
  });

  it('reads time windows that wrap past midnight', () => {
    expect(inTimeWindow(23 * 60 + 58, 23 * 60 + 55, 30)).toBe(true);
    expect(inTimeWindow(10, 23 * 60 + 55, 30)).toBe(true);
    expect(inTimeWindow(31, 23 * 60 + 55, 30)).toBe(false);
    expect(inTimeWindow(20 * 60, 18 * 60, 22 * 60)).toBe(true);
    expect(evalCondition({ time: { from: '18:30', until: '20:00' } }, ctx)).toBe(false);
    expect(evalCondition({ time: { from: '19:59', until: '20:01' } }, ctx)).toBe(true);
  });
});

describe('the objectives graph', () => {
  const chain = graph([
    { id: 'objective:t.first', chapter: 'n1', completeWhen: { flag: 'flag:t.one' } },
    {
      id: 'objective:t.second',
      chapter: 'n1',
      requires: ['objective:t.first'],
      completeOn: { event: 'interactable:used', where: { tag: 'phone' } },
      sets: [{ flag: 'flag:t.two' }],
    },
    {
      id: 'objective:t.third',
      chapter: 'n1',
      requires: ['objective:t.second'],
      completeWhen: { flag: 'flag:t.two' },
      sets: [{ flag: 'flag:t.end', value: 'yes' }],
    },
  ]);

  it('opens what has no prerequisites and waits', () => {
    const r = evaluateObjectives(chain, {}, ctxOf());
    expect(r.states).toEqual({ 'objective:t.first': 'active' });
    expect(r.changes).toEqual([{ id: 'objective:t.first', to: 'active' }]);
    expect(r.sets).toEqual([]);
  });

  it('a flag finishes an objective and opens the next', () => {
    const r = evaluateObjectives(
      chain,
      { 'objective:t.first': 'active' },
      ctxOf({ 'flag:t.one': true }),
    );
    expect(r.states).toEqual({ 'objective:t.first': 'done', 'objective:t.second': 'active' });
    expect(r.changes).toEqual([
      { id: 'objective:t.first', to: 'done' },
      { id: 'objective:t.second', to: 'active' },
    ]);
  });

  it('an event finishes an active objective; its flags count at once down the chain', () => {
    const states = { 'objective:t.first': 'done', 'objective:t.second': 'active' } as const;
    const wrong = evaluateObjectives(chain, states, ctxOf(), {
      type: 'interactable:used',
      payload: { tag: 'bell' },
    });
    expect(wrong.changes).toEqual([]);
    const r = evaluateObjectives(chain, states, ctxOf(), {
      type: 'interactable:used',
      payload: { tag: 'phone', id: 'x' },
    });
    expect(r.states['objective:t.second']).toBe('done');
    // Third opened and finished in the same evaluation: second's flag already counts.
    expect(r.states['objective:t.third']).toBe('done');
    expect(r.sets).toEqual([
      { flag: 'flag:t.two', value: true },
      { flag: 'flag:t.end', value: 'yes' },
    ]);
  });

  it('an event never finishes an objective that opens in the same evaluation', () => {
    const r = evaluateObjectives(chain, {}, ctxOf({ 'flag:t.one': true }), {
      type: 'interactable:used',
      payload: { tag: 'phone' },
    });
    expect(r.states).toEqual({ 'objective:t.first': 'done', 'objective:t.second': 'active' });
  });

  it('activeWhen gates an objective whose prerequisites are done', () => {
    const g = graph([
      {
        id: 'objective:t.night2',
        chapter: 'n2',
        activeWhen: { chapter: 'n2' },
        completeWhen: { flag: 'flag:t.x' },
      },
    ]);
    expect(evaluateObjectives(g, {}, ctxOf()).states).toEqual({});
    expect(evaluateObjectives(g, {}, ctxOf({}, { chapter: 'n2' })).states).toEqual({
      'objective:t.night2': 'active',
    });
  });

  it('never moves an objective backwards, and an unchanged state reports nothing', () => {
    const done = { 'objective:t.first': 'done', 'objective:t.second': 'active' } as const;
    const r = evaluateObjectives(chain, done, ctxOf());
    expect(r.states).toEqual(done);
    expect(r.changes).toEqual([]);
  });

  it('rejects cycles, unknown prerequisites and objectives with no way to finish', () => {
    expect(() =>
      graph([
        {
          id: 'objective:t.a',
          chapter: 'n1',
          requires: ['objective:t.b'],
          completeWhen: { flag: 'flag:t.x' },
        },
        {
          id: 'objective:t.b',
          chapter: 'n1',
          requires: ['objective:t.a'],
          completeWhen: { flag: 'flag:t.x' },
        },
      ]),
    ).toThrow(/cycle/);
    expect(() =>
      graph([
        {
          id: 'objective:t.a',
          chapter: 'n1',
          requires: ['objective:t.zz'],
          completeWhen: { flag: 'flag:t.x' },
        },
      ]),
    ).toThrow(/unknown/);
    expect(() => graph([{ id: 'objective:t.a', chapter: 'n1' }])).toThrow(/completeWhen/);
  });
});

describe('the story content', () => {
  const allConditions = (o: ObjectiveDef): Condition[] =>
    [o.activeWhen, o.completeWhen].filter((c): c is Condition => c !== undefined);

  it('declares every flag it names, and every flag is well formed', () => {
    for (const key of Object.keys(FLAG_DEFS)) expect(FlagKeySchema.parse(key)).toBe(key);
    for (const o of OBJECTIVES) {
      for (const c of allConditions(o))
        for (const f of conditionFlags(c)) expect(isFlagKey(f), f).toBe(true);
      for (const s of o.sets) expect(isFlagKey(s.flag), s.flag).toBe(true);
    }
  });

  it('waits only for story events', () => {
    for (const o of OBJECTIVES) {
      if (o.completeOn) expect(STORY_EVENTS as readonly string[]).toContain(o.completeOn.event);
    }
  });

  it('gives every objective, tale and note its text', () => {
    const texts = en.journal;
    for (const o of OBJECTIVES) expect(texts.objectives, o.id).toHaveProperty([o.id]);
    for (const t of TALES) expect(texts.tales, t.id).toHaveProperty([t.id]);
    for (const n of NOTES) expect(texts.notes, n.id).toHaveProperty([n.id]);
    expect(TALES).toHaveLength(25);
  });

  it('walks the skeleton: the Prologue, then each night’s midnight and riddle', () => {
    let states = {};
    const flags: Record<string, boolean | string> = {};
    const step = (
      extra: Partial<Ctx> = {},
      event: { type: string; payload: Record<string, unknown> } | null = null,
    ) => {
      const r = evaluateObjectives(OBJECTIVES, states, ctxOf(flags, extra), event);
      states = r.states;
      for (const s of r.sets) flags[s.flag] = s.value as boolean | string;
      return r;
    };
    step({ chapter: 'prologue', night: 0 });
    expect(states).toMatchObject({ 'objective:prologue.reach-dhaba': 'active' });
    flags['flag:prologue.arrived'] = true;
    step({ chapter: 'prologue', night: 0 });
    step(
      { chapter: 'prologue', night: 0 },
      { type: 'interactable:used', payload: { tag: 'phone' } },
    );
    expect(flags['flag:prologue.phone-answered']).toBe(true);
    // P16.1: the radio once the call's over, the shrine once Bhola's told his rules, then sleep
    // once the first Nishi has called.
    flags['flag:prologue.call-done'] = true;
    step({ chapter: 'prologue', night: 0 });
    expect(states).toMatchObject({ 'objective:prologue.take-radio': 'active' });
    flags['flag:prologue.radio-given'] = true;
    flags['flag:prologue.radio-done'] = true;
    step({ chapter: 'prologue', night: 0 });
    expect(states).toMatchObject({ 'objective:prologue.light-shrine': 'active' });
    flags['flag:prologue.shrine-lit'] = true;
    step({ chapter: 'prologue', night: 0 });
    expect(states).not.toMatchObject({ 'objective:prologue.rest': 'active' });
    flags['flag:prologue.nishi-survived'] = true;
    step({ chapter: 'prologue', night: 0 });
    expect(states).toMatchObject({ 'objective:prologue.rest': 'active' });
    flags['flag:prologue.done'] = true;
    step({ chapter: 'prologue', night: 0 });
    expect(states).toMatchObject({ 'objective:prologue.rest': 'done' });
    for (const n of [1, 2, 3, 4] as const) {
      step({ chapter: `n${n}`, night: n });
      expect(states).toMatchObject({ [`objective:n${n}.midnight`]: 'active' });
      flags[`flag:n${n}.broadcast-done`] = true;
      step({ chapter: `n${n}`, night: n });
      flags[`flag:n${n}.riddle-done`] = true;
      step({ chapter: `n${n}`, night: n });
      expect(states).toMatchObject({ [`objective:n${n}.riddle`]: 'done' });
    }
    flags['flag:n5.broadcast-done'] = true;
    flags['flag:n5.riddle-done'] = true;
    step({ chapter: 'n5', night: 5 });
    expect(states).toMatchObject({ 'objective:n5.answer': 'done' });
  });
});
