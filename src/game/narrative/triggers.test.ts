import { isDocumentId } from '@content/documents';
import { isFlagKey } from '@content/narrative/flags';
import { NOTES } from '@content/narrative/notes';
import { TRIGGERS } from '@content/narrative/triggers';
import type { PoiPrefab } from '@content/pois';
import { POI_PREFABS } from '@content/pois';
import type { StoryAction, TriggerDef } from '@content/schemas/narrative.schema';
import { TriggersSchema } from '@content/schemas/narrative.schema';
import { KALAGHAT } from '@content/world/layout';
import { describe, expect, it, vi } from 'vitest';
import type { StoryPorts } from './actions';
import { runStoryAction } from './actions';
import type { StoryContext } from './conditions';
import { conditionFlags } from './conditions';
import type { Narrative } from './narrative';
import { STORY_EVENTS } from './narrative';
import type { PlacedTrigger, TriggerView } from './triggers';
import {
  createTriggerState,
  lookingAt,
  placeTriggers,
  stepTriggers,
  triggerEvent,
} from './triggers';

const ctxOf = (over: Partial<StoryContext> = {}): StoryContext => ({
  flag: () => undefined,
  carried: () => false,
  tales: 0,
  night: 1,
  minuteOfDay: 20 * 60,
  chapter: 'n1',
  objective: () => 'locked',
  ...over,
});
const view = (x: number, z: number, yawDeg = 0, pitchDeg = 0): TriggerView => ({
  x,
  y: 0,
  z,
  eyeM: 1.6,
  yawRad: (yawDeg * Math.PI) / 180,
  pitchRad: (pitchDeg * Math.PI) / 180,
});
const POIS = [{ id: 'poi:a', position: [100, 50] as const }];
const place = (list: readonly unknown[]): readonly PlacedTrigger[] =>
  placeTriggers(TriggersSchema.parse(list), POIS, () => 10).placed;
const note = [{ do: 'note', note: 'note:n1.gate-chained' }];

/** Steps the list once and returns the ids that fired. */
function step(
  list: readonly PlacedTrigger[],
  state: ReturnType<typeof createTriggerState>,
  v: TriggerView,
  ctx = ctxOf(),
  dt = 0.1,
): string[] {
  const out: PlacedTrigger[] = [];
  stepTriggers(list, state, v, ctx, dt, out);
  return out.map((t) => t.def.id);
}

describe('placing triggers', () => {
  it('places by a prefab marker turned with its POI, and drops a missing marker (P17)', () => {
    // A POI turned 90°: its marker 2 m along local +x lies 2 m along world −z.
    const markers = (poi: { readonly id: string }, id: string) =>
      poi.id === 'poi:t' && id === 'door' ? ([0, 1.5, -2] as const) : null;
    const { placed, missing } = placeTriggers(
      TriggersSchema.parse([
        {
          id: 'trigger:t.marker',
          when: { kind: 'enter', area: { poi: 'poi:t', marker: 'door', at: [1, 0], radiusM: 2 } },
          actions: note,
        },
        {
          id: 'trigger:t.look-marker',
          when: {
            kind: 'look-at',
            target: { poi: 'poi:t', marker: 'door', at: [0, 0.5, 0] },
            withinDeg: 5,
            maxM: 50,
          },
          actions: note,
        },
        {
          id: 'trigger:t.no-marker',
          when: { kind: 'enter', area: { poi: 'poi:t', marker: 'nowhere', radiusM: 2 } },
          actions: note,
        },
      ]),
      [{ id: 'poi:t', position: [100, 200], yawDeg: 90 }],
      () => 10,
      markers,
    );
    expect(placed[0]?.area).toEqual({ x: 101, z: 198, r: 2 });
    expect(placed[1]?.target).toEqual({ x: 100, y: 12, z: 198 });
    expect(missing).toEqual(['trigger:t.no-marker']);
  });

  it('moves POI areas and look targets to the POI and drops the ones whose POI is missing', () => {
    const { placed, missing } = placeTriggers(
      TriggersSchema.parse([
        {
          id: 'trigger:t.area',
          when: { kind: 'enter', area: { poi: 'poi:a', at: [5, -5], radiusM: 3 } },
          actions: note,
        },
        {
          id: 'trigger:t.look',
          when: {
            kind: 'look-at',
            target: { poi: 'poi:a', at: [0, 20, 0] },
            withinDeg: 5,
            maxM: 100,
          },
          actions: note,
        },
        {
          id: 'trigger:t.gone',
          when: { kind: 'enter', area: { poi: 'poi:zz', radiusM: 3 } },
          actions: note,
        },
      ]),
      POIS,
      () => 10,
    );
    expect(placed.map((p) => p.area ?? p.target)).toEqual([
      { x: 105, z: 45, r: 3 },
      { x: 100, y: 30, z: 50 },
    ]);
    expect(missing).toEqual(['trigger:t.gone']);
  });
});

describe('trigger edges', () => {
  it('enter fires on the way in (inside at the first tick counts), once', () => {
    const list = place([
      {
        id: 'trigger:t.in',
        when: { kind: 'enter', area: { poi: 'poi:a', radiusM: 10 } },
        actions: note,
      },
    ]);
    const s = createTriggerState();
    expect(step(list, s, view(100, 55))).toEqual(['trigger:t.in']);
    expect(step(list, s, view(100, 55))).toEqual([]);
    expect(step(list, s, view(0, 0))).toEqual([]);
    expect(step(list, s, view(100, 55))).toEqual([]);
    expect([...s.fired]).toEqual(['trigger:t.in']);
  });

  it('an entry stays armed while inside: conditions that come true later still fire it', () => {
    const list = place([
      {
        id: 'trigger:t.late',
        when: { kind: 'enter', area: { poi: 'poi:a', radiusM: 10 } },
        conditions: { chapter: 'prologue' },
        actions: note,
      },
    ]);
    const s = createTriggerState();
    expect(step(list, s, view(100, 55))).toEqual([]);
    expect(step(list, s, view(100, 55), ctxOf({ chapter: 'prologue' }))).toEqual([
      'trigger:t.late',
    ]);
    // Left and back while the condition fails: armed again, fires when it holds.
    const s2 = createTriggerState();
    step(list, s2, view(100, 55));
    step(list, s2, view(0, 0), ctxOf({ chapter: 'prologue' }));
    expect(step(list, s2, view(100, 55))).toEqual([]);
    expect(step(list, s2, view(100, 55), ctxOf({ chapter: 'prologue' }))).toEqual([
      'trigger:t.late',
    ]);
  });

  it('exit fires only after being inside; a repeating trigger waits out its cooldown', () => {
    const list = place([
      {
        id: 'trigger:t.out',
        when: { kind: 'exit', area: { poi: 'poi:a', radiusM: 10 } },
        once: false,
        cooldownS: 5,
        actions: note,
      },
    ]);
    const s = createTriggerState();
    expect(step(list, s, view(0, 0))).toEqual([]);
    expect(step(list, s, view(100, 50))).toEqual([]);
    expect(step(list, s, view(0, 0))).toEqual(['trigger:t.out']);
    expect(step(list, s, view(100, 50))).toEqual([]);
    expect(step(list, s, view(0, 0))).toEqual([]); // 0.2 s later: cooling down
    step(list, s, view(100, 50), ctxOf(), 6);
    expect(step(list, s, view(0, 0))).toEqual(['trigger:t.out']);
    expect(s.fired.size).toBe(0);
  });

  it('look-at needs the target near the view centre, in range, held, and re-arms on a look away', () => {
    // Target 100 m north (−z) at eye height: yaw 0 looks at it.
    const list = place([
      {
        id: 'trigger:t.look',
        when: {
          kind: 'look-at',
          target: { at: [0, 1.6, -100] },
          withinDeg: 5,
          maxM: 150,
          holdS: 0.3,
        },
        once: false,
        actions: note,
      },
    ]);
    const s = createTriggerState();
    expect(step(list, s, view(0, 0, 0))).toEqual([]);
    expect(step(list, s, view(0, 0, 0))).toEqual([]);
    expect(step(list, s, view(0, 0, 0))).toEqual(['trigger:t.look']);
    expect(step(list, s, view(0, 0, 0), ctxOf(), 1)).toEqual([]); // still looking: not again
    expect(step(list, s, view(0, 0, 90))).toEqual([]); // away
    for (let i = 0; i < 2; i++) step(list, s, view(0, 0, 3));
    expect(step(list, s, view(0, 0, 3))).toEqual(['trigger:t.look']);
    expect(lookingAt(view(0, 0, 0, 10), { x: 0, y: 1.6, z: -100 }, 5, 150)).toBe(false);
    expect(lookingAt(view(0, 0, 0), { x: 0, y: 1.6, z: -200 }, 5, 150)).toBe(false);
  });

  it('time windows and conditions fire as they become true; `conditions` gate the fire', () => {
    const list = place([
      {
        id: 'trigger:t.time',
        when: { kind: 'time', from: '23:00', until: '23:55' },
        conditions: { night: { max: 1 } },
        actions: note,
      },
      {
        id: 'trigger:t.flag',
        when: { kind: 'flag', condition: { flag: 'flag:t.x' } },
        once: false,
        actions: note,
      },
    ]);
    const s = createTriggerState();
    const flags: Record<string, boolean> = {};
    const at = (min: number, night = 1) =>
      step(list, s, view(0, 0), ctxOf({ minuteOfDay: min, night, flag: (k) => flags[k] }));
    expect(at(22 * 60)).toEqual([]);
    expect(at(23 * 60 + 10)).toEqual(['trigger:t.time']);
    flags['flag:t.x'] = true;
    expect(at(23 * 60 + 20)).toEqual(['trigger:t.flag']);
    expect(at(23 * 60 + 21)).toEqual([]);
    flags['flag:t.x'] = false;
    at(23 * 60 + 22);
    flags['flag:t.x'] = true;
    expect(at(23 * 60 + 23)).toEqual(['trigger:t.flag']);
    // Night 2's window: the condition says no (and it was once anyway).
    const s2 = createTriggerState();
    expect(step(list, s2, view(0, 0), ctxOf({ minuteOfDay: 23 * 60 + 5, night: 2 }))).toEqual([]);
  });

  it('event triggers fire on a matching story event; a loaded fired set holds once-only ones', () => {
    const list = place([
      {
        id: 'trigger:t.ev',
        when: { kind: 'event', match: { event: 'nishi:ended', where: { how: 'survived' } } },
        actions: note,
      },
    ]);
    const s = createTriggerState();
    const out: PlacedTrigger[] = [];
    triggerEvent(list, s, { type: 'nishi:ended', payload: { how: 'taken' } }, ctxOf(), out);
    expect(out).toEqual([]);
    triggerEvent(list, s, { type: 'nishi:ended', payload: { how: 'survived' } }, ctxOf(), out);
    expect(out.map((t) => t.def.id)).toEqual(['trigger:t.ev']);
    const loaded = createTriggerState(['trigger:t.ev']);
    const again: PlacedTrigger[] = [];
    triggerEvent(
      list,
      loaded,
      { type: 'nishi:ended', payload: { how: 'survived' } },
      ctxOf(),
      again,
    );
    expect(again).toEqual([]);
  });
});

describe('story actions', () => {
  it('reach the narrative, the voice, the Director, the Nishi and sequences', () => {
    const narrative = { setFlag: vi.fn(), addNote: vi.fn() } as unknown as Narrative;
    const ports: StoryPorts = {
      narrative,
      playVoice: vi.fn(),
      queueScare: vi.fn(),
      callNishi: vi.fn(),
      runSequence: vi.fn(),
      point: vi.fn(() => ({ x: 1, y: 2, z: 3 })),
      collectTale: vi.fn(),
      showHint: vi.fn(),
      playSound: vi.fn(),
      takeItem: vi.fn(),
      readDocument: vi.fn(),
    };
    const actions: StoryAction[] = [
      { do: 'setFlag', flag: 'flag:n1.riddle-done', value: true },
      { do: 'note', note: 'note:n1.gate-chained' },
      { do: 'voice', line: 'line:test-backup', radio: true, from: { poi: 'poi:a', at: [0, 1, 0] } },
      { do: 'scare', scare: 'scare:door-slam' },
      { do: 'nishi', voice: 'sharda', third: true, spare: false },
      { do: 'nishi', third: false, spare: true },
      { do: 'sequence', sequence: 'sequence:test', interrupt: false },
      { do: 'tale', tale: 'tale:01', via: 'tape' },
      { do: 'hint', actions: ['flashlight', 'radio'] },
    ];
    for (const a of actions) runStoryAction(a, ports);
    expect(narrative.setFlag).toHaveBeenCalledWith('flag:n1.riddle-done', true);
    expect(narrative.addNote).toHaveBeenCalledWith('note:n1.gate-chained');
    expect(ports.playVoice).toHaveBeenCalledWith('line:test-backup', {
      radio: true,
      at: { x: 1, y: 2, z: 3 },
    });
    expect(ports.queueScare).toHaveBeenCalledWith('scare:door-slam');
    expect(ports.callNishi).toHaveBeenCalledWith({ voice: 'sharda', third: true });
    expect(ports.callNishi).toHaveBeenCalledWith({ third: false, spare: true });
    expect(ports.runSequence).toHaveBeenCalledWith('sequence:test', false);
    expect(ports.collectTale).toHaveBeenCalledWith('tale:01', 'tape');
    expect(ports.showHint).toHaveBeenCalledWith(['flashlight', 'radio']);
  });
});

describe('the story’s triggers', () => {
  const pois = new Set(KALAGHAT.pois.map((p) => p.id));
  const notes = new Set(NOTES.map((n) => n.id));
  const flagsOf = (t: TriggerDef): string[] => [
    ...(t.conditions ? conditionFlags(t.conditions) : []),
    ...(t.when.kind === 'flag' ? conditionFlags(t.when.condition) : []),
    ...t.actions.flatMap((a) => (a.do === 'setFlag' ? [a.flag] : [])),
  ];

  it('name declared flags, known notes, story events and POIs of the open world', () => {
    const prefabs: Readonly<Record<string, PoiPrefab | undefined>> = POI_PREFABS;
    const kinds = new Set<string>();
    for (const t of TRIGGERS) {
      kinds.add(t.when.kind);
      for (const f of flagsOf(t)) expect(isFlagKey(f), `${t.id}: ${f}`).toBe(true);
      for (const a of t.actions) if (a.do === 'note') expect(notes.has(a.note), a.note).toBe(true);
      for (const a of t.actions) {
        if (a.do === 'read') expect(isDocumentId(a.document), a.document).toBe(true);
      }
      if (t.when.kind === 'event')
        expect(STORY_EVENTS as readonly string[]).toContain(t.when.match.event);
      const poi =
        t.when.kind === 'enter' || t.when.kind === 'exit'
          ? t.when.area.poi
          : t.when.kind === 'look-at'
            ? t.when.target.poi
            : undefined;
      if (poi) expect(pois.has(poi), `${t.id}: ${poi}`).toBe(true);
      // A named marker (P17) must be its prefab's, once that prefab is built out (a worker's stub
      // has no markers yet).
      const marker =
        t.when.kind === 'enter' || t.when.kind === 'exit'
          ? t.when.area.marker
          : t.when.kind === 'look-at'
            ? t.when.target.marker
            : undefined;
      const markers = poi ? prefabs[poi]?.markers : undefined;
      if (marker && markers && Object.keys(markers).length > 0) {
        expect(Object.hasOwn(markers, marker), `${t.id}: ${poi} marker ${marker}`).toBe(true);
      }
    }
    // Every kind but exit is exercised by content.
    expect([...kinds].sort()).toEqual(['enter', 'event', 'flag', 'look-at', 'time']);
  });
});
