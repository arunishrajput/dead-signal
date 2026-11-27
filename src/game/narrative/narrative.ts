import type { FlagKey } from '@content/narrative/flags';
import { isFlagKey } from '@content/narrative/flags';
import { NOTES } from '@content/narrative/notes';
import { OBJECTIVES } from '@content/narrative/objectives';
import type { ChapterId, FlagValue, ObjectiveDef } from '@content/schemas/narrative.schema';
import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { GameEventBus, GameEvents } from '@game/events';
import { countOf } from '@game/items/inventory';
import type { FlagsStore } from '@game/stores/flags.store';
import { setFlag } from '@game/stores/flags.store';
import type { InventoryStore } from '@game/stores/inventory.store';
import type { JournalStore } from '@game/stores/journal.store';
import type { StoryContext } from './conditions';
import type { StoryEvent } from './objectives';
import { awaitedEvents, evaluateObjectives } from './objectives';

const narrativeLog = log.logger('narrative');

/**
 * The game events the story may wait for (`completeOn`, P15.2's event triggers): a content test
 * checks every name content uses is here.
 */
export const STORY_EVENTS = [
  'interactable:used',
  'item:picked',
  'pickup:taken',
  'document:found',
  'examine:discovered',
  'door:opened',
  'door:unlocked',
  'door:locked',
  'container:emptied',
  'shrine:lit',
  'diya:lit',
  'protection:placed',
  'hide:entered',
  'bell:rung',
  'creature:repelled',
  'nishi:ended',
  'radio:switched',
  'radio:tuned',
  'broadcast:ended',
  'game:saved',
  'sequence:ended',
  'chapter:started',
  'broadcast:started',
  'broadcast:name-heard',
  'tale:collected',
  'riddle:asked',
  'riddle:answered',
  'lock:opened',
  'mashaal:lit',
  'mashaal:burnt',
  'ladder:entered',
  'ladder:top',
  'ladder:left',
] as const satisfies readonly (keyof GameEvents)[];
export type StoryEventName = (typeof STORY_EVENTS)[number];

export type NarrativeDeps = {
  readonly events: GameEventBus;
  readonly flags: FlagsStore;
  readonly inventory: InventoryStore;
  readonly journal: JournalStore;
  /** The story's clock: the night and the time of day (minutes after midnight). */
  readonly clock: { readonly night: number; readonly minuteOfDay: number };
  /** The chapter now (P15.4's manager; the night's until then). */
  readonly chapter: () => ChapterId;
  /** The objectives graph (default: content's). */
  readonly objectives?: readonly ObjectiveDef[];
};

/** The story's state for the rest of the game (triggers, sequences, the chapter manager). */
export type Narrative = {
  setFlag(key: FlagKey, value?: FlagValue): void;
  flag(key: string): FlagValue | undefined;
  /** Jots a note in the diary (once). */
  addNote(id: string): void;
  /** What a condition reads, now. */
  context(): StoryContext;
  /** Re-evaluates the objectives now (with an event they may wait for). */
  evaluate(event?: StoryEvent | null): void;
  /** Marks the objectives for re-evaluation at the next tick (a flag, an item, the clock moved). */
  touch(): void;
  /** One tick: evaluates if anything changed since the last. */
  update(): void;
  /** Starts listening to the stores and the events it waits for; returns the detach. */
  attach(): () => void;
};

/**
 * The narrative core (P15.1): flags (typed keys through `setFlag`), the objectives graph
 * evaluated whenever the flags, the inventory or the clock's night change (and at once on an
 * event an objective waits for), the diary's notes. Writes the journal store only on change and
 * emits `objective:started`, `objective:done`, `note:added`.
 */
export function createNarrative(deps: NarrativeDeps): Narrative {
  const { events, flags, inventory, journal, clock } = deps;
  const defs = deps.objectives ?? OBJECTIVES;
  const noteIds = new Set(NOTES.map((n) => n.id));
  let dirty = true;
  let night = clock.night;
  let minute = clock.minuteOfDay;

  const context = (): StoryContext => {
    const inv = inventory.getState();
    const states = journal.getState().objectives;
    return {
      flag: (key) => flags.getState()[key],
      carried: (id) => countOf(inv, id as Parameters<typeof countOf>[1]) > 0,
      tales: inv.tales.length,
      night: clock.night,
      minuteOfDay: clock.minuteOfDay,
      chapter: deps.chapter(),
      objective: (id) => states[id] ?? 'locked',
    };
  };

  const evaluate = (event: StoryEvent | null = null): void => {
    dirty = false;
    const before = journal.getState();
    const result = evaluateObjectives(defs, before.objectives, context(), event);
    if (result.changes.length > 0) {
      const opened = [...before.opened];
      for (const c of result.changes) if (c.to === 'active') opened.push(c.id);
      journal.setState({ objectives: result.states, opened });
      for (const c of result.changes) {
        narrativeLog.info(`${c.id} ${c.to === 'active' ? 'opened' : 'done'}`);
        events.emit(c.to === 'active' ? 'objective:started' : 'objective:done', { id: c.id });
      }
    }
    for (const s of result.sets) setFlag(flags, events, s.flag, s.value);
  };

  const touch = (): void => {
    dirty = true;
  };
  const awaited = awaitedEvents(defs);

  return {
    setFlag: (key, value = true) => setFlag(flags, events, key, value),
    flag: (key) => flags.getState()[key],
    addNote: (id) => {
      if (!noteIds.has(id)) {
        narrativeLog.warn(`unknown note ${id}`);
        return;
      }
      const { notes } = journal.getState();
      if (notes.includes(id)) return;
      journal.setState({ notes: [...notes, id] });
      events.emit('note:added', { id });
    },
    context,
    evaluate,
    touch,
    update: () => {
      // The clock's night and time windows: a minute's change is enough to look again.
      if (clock.night !== night || clock.minuteOfDay !== minute) {
        night = clock.night;
        minute = clock.minuteOfDay;
        dirty = true;
      }
      if (dirty) evaluate();
    },
    attach: () => {
      dirty = true;
      const unsubscribe = [
        flags.subscribe(touch),
        inventory.subscribe(touch),
        ...STORY_EVENTS.filter((name) => awaited.has(name)).map((name) =>
          events.on(name, (payload) => evaluate({ type: name, payload })),
        ),
      ];
      return () => {
        for (const u of unsubscribe) u();
      };
    },
  };
}

/**
 * Runs the narrative in the `update` phase at a few hertz (it reacts to events at once) and adds
 * its debug hooks: `__DS__.narrative.{setFlag(key, value?), note(id), evaluate()}`,
 * `__DS__.state().narrative` (flags, objectives, notes, chapter).
 */
export function registerNarrative(
  scheduler: Scheduler,
  narrative: Narrative,
  deps: Pick<NarrativeDeps, 'flags' | 'journal' | 'chapter'>,
): () => void {
  const removers = [
    narrative.attach(),
    scheduler.register({
      id: 'narrative.objectives',
      phase: 'update',
      order: 80,
      tickHz: 4,
      enabled: true,
      update: () => narrative.update(),
    }),
    exposeDebug('narrative', {
      setFlag: (key: string, value: FlagValue = true) => {
        if (!isFlagKey(key)) narrativeLog.warn(`${key} isn't a declared flag`);
        narrative.setFlag(key as FlagKey, value);
      },
      note: (id: string) => narrative.addNote(id),
      evaluate: () => narrative.evaluate(),
    }),
    exposeDebugState('narrative', () => {
      const j = deps.journal.getState();
      return {
        chapter: deps.chapter(),
        flags: deps.flags.getState(),
        objectives: j.objectives,
        opened: j.opened,
        notes: j.notes,
      };
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
