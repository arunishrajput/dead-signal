import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import type { StoryStore } from '@game/stores/story.store';
import type { StoryPorts } from './actions';
import { runStoryAction } from './actions';
import type { Narrative } from './narrative';
import { STORY_EVENTS } from './narrative';
import type { PlacedTrigger } from './triggers';
import { createTriggerState, stepTriggers, triggerEvent } from './triggers';

const storyLog = log.logger('narrative');

export type TriggersDeps = {
  readonly narrative: Narrative;
  readonly pose: PlayerPose;
  readonly events: GameEventBus;
  readonly story: StoryStore;
  /** The level's triggers (`placeTriggers`). */
  readonly triggers: readonly PlacedTrigger[];
  readonly ports: StoryPorts;
  /** Ticks a second (default 10). */
  readonly tickHz?: number;
};

/**
 * The story's triggers in a level (P15.2): `narrative.triggers` (update, after the objectives,
 * 10 Hz) steps the area, look, time and condition triggers against the player's pose and the
 * story's state; story events fire event triggers at once. A fired trigger's actions run in
 * order; once-only fires are recorded in the story store (saved). Debug:
 * `__DS__.triggers.{fire(id), list()}`, `__DS__.state().triggers` (fired, inside).
 */
export function registerTriggers(scheduler: Scheduler, deps: TriggersDeps): () => void {
  const { narrative, pose, events, story, triggers, ports } = deps;
  const state = createTriggerState(story.getState().fired);
  const fired: PlacedTrigger[] = [];
  // Records the once-only fires in the story store. Before the actions run too: an action that
  // writes the story store at once (a sequence's start) would otherwise reach the subscription
  // below with the old list, and the fire would be forgotten (P16.1).
  const record = (): void => {
    if (state.fired.size !== story.getState().fired.length) {
      story.setState({ fired: [...state.fired] });
    }
  };
  const run = (): void => {
    record();
    const batch = fired.splice(0);
    for (const t of batch) {
      storyLog.info(`${t.def.id} fired`);
      for (const a of t.def.actions) runStoryAction(a, ports);
    }
    record();
  };
  const eventNames = new Set(
    triggers.flatMap((t) => (t.def.when.kind === 'event' ? [t.def.when.match.event] : [])),
  );
  for (const name of eventNames) {
    if (!(STORY_EVENTS as readonly string[]).includes(name))
      storyLog.warn(`trigger waits for ${name}`);
  }
  const removers = [
    ...STORY_EVENTS.filter((name) => eventNames.has(name)).map((name) =>
      events.on(name, (payload) => {
        triggerEvent(triggers, state, { type: name, payload }, narrative.context(), fired);
        run();
      }),
    ),
    // A load replaces the fired set (the story slice applies before this registers; debug loads).
    story.subscribe((next) => {
      if (next.fired.length === state.fired.size) return;
      state.fired.clear();
      for (const id of next.fired) state.fired.add(id);
    }),
    scheduler.register({
      id: 'narrative.triggers',
      phase: 'update',
      order: 81,
      tickHz: deps.tickHz ?? 10,
      enabled: true,
      update: (_ctx, dtS) => {
        stepTriggers(triggers, state, pose, narrative.context(), dtS, fired);
        if (fired.length > 0) run();
      },
    }),
    exposeDebug('triggers', {
      /** Runs a trigger's actions now, whatever its edge and conditions (it counts as fired). */
      fire: (id: string) => {
        const t = triggers.find((x) => x.def.id === id);
        if (!t) return false;
        if (t.def.once) state.fired.add(id);
        fired.push(t);
        run();
        return true;
      },
      list: () => triggers.map((t) => t.def.id),
    }),
    exposeDebugState('triggers', () => ({
      fired: [...state.fired],
      inside: [...state.inside].filter(([, v]) => v).map(([k]) => k),
    })),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
