import { STORY_TUNING } from '@content/tuning/story';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { GameTime } from '@game/atmosphere/time';
import type { GameEventBus } from '@game/events';
import type { ChapterManager } from './chapters.system';
import type { Narrative } from './narrative';
import type { Riddler } from './riddler';

/**
 * Runs the riddles (P15.7): a night's broadcast over, its riddle is asked `startAfterS` later; a
 * game loaded after the broadcast (the autosave) asks it again at once; a new chapter stops one;
 * a Nishi's take reaches the last riddle's silence. Each frame (update, order 84). Debug:
 * `__DS__.riddle.start(night?, speed?)`, `__DS__.state().riddle` (night, phase, t, word, heldS).
 */
export function registerRiddles(
  scheduler: Scheduler,
  deps: {
    readonly riddler: Riddler;
    readonly events: GameEventBus;
    readonly time: GameTime;
    readonly chapters: () => ChapterManager | null;
    readonly narrative: Narrative;
  },
): () => void {
  const { riddler, events, time, chapters, narrative } = deps;
  let pending: { night: number; inS: number } | null = null;
  const due = (night: number): boolean => {
    const def = chapters()?.def();
    return (
      def !== undefined &&
      def.night === night &&
      def.broadcast !== null &&
      Boolean(narrative.flag(`flag:n${night}.broadcast-done`)) &&
      !narrative.flag(`flag:n${night}.riddle-done`)
    );
  };
  const removers = [
    events.on('broadcast:ended', (e) => {
      pending = { night: e.night, inS: STORY_TUNING.riddle.startAfterS };
    }),
    events.on('chapter:started', () => {
      pending = null;
      riddler.abort();
    }),
    events.on('nishi:ended', (e) => {
      if (e.how === 'taken') riddler.nishiTaken();
    }),
    scheduler.register({
      id: 'narrative.riddles',
      phase: 'update',
      order: 84,
      enabled: true,
      init: () => {
        // Loaded after the broadcast: the riddle again.
        if (due(time.night)) pending = { night: time.night, inS: STORY_TUNING.riddle.startAfterS };
      },
      update: (_ctx, dtS) => {
        if (pending) {
          pending.inS -= dtS;
          if (pending.inS <= 0) {
            const { night } = pending;
            pending = null;
            if (due(night)) riddler.start(night);
          }
        }
        riddler.update(dtS);
      },
    }),
    exposeDebug('riddle', {
      start: (night?: number, speed?: number) => riddler.start(night ?? time.night, speed),
    }),
    exposeDebugState('riddle', () => {
      const r = riddler.running;
      return r
        ? {
            night: r.night,
            phase: r.phase,
            t: Math.round(r.t * 10) / 10,
            word: r.word,
            heldS: r.heldS,
          }
        : null;
    }),
  ];
  return () => {
    for (const remove of removers) remove();
    riddler.abort();
  };
}
