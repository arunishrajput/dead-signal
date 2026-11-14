import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { StoryStore } from '@game/stores/story.store';
import type { SequenceRunner } from './sequences';

/**
 * Runs the story's sequences (P15.3): `narrative.sequences` (update, order 82, every frame: looks
 * and fades are smooth). The sequence running is kept in the story store, so a save taken mid-way
 * loads with it skipped to its end (what lasts applied, see `createSequenceRunner`). Debug:
 * `__DS__.sequence.{run(id), skip()}`, `__DS__.state().sequence` (running, t).
 */
export function registerSequences(
  scheduler: Scheduler,
  deps: { readonly runner: SequenceRunner; readonly story: StoryStore },
): () => void {
  const { runner, story } = deps;
  // A save from mid-sequence: finish it the way a skip does.
  const loaded = story.getState().running;
  if (loaded) runner.skip(loaded);
  const removers = [
    scheduler.register({
      id: 'narrative.sequences',
      phase: 'update',
      order: 82,
      enabled: true,
      update: (_ctx, dtS) => runner.update(dtS),
      dispose: () => runner.abort(),
    }),
    exposeDebug('sequence', {
      run: (id: string) => runner.start(id),
      skip: () => runner.skip(),
    }),
    exposeDebugState('sequence', () => {
      const r = runner.running;
      return { running: r?.id ?? null, t: r ? Math.round(r.t * 100) / 100 : null };
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
