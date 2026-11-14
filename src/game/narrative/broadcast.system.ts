import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { OtherWorld } from '@game/atmosphere/other-world';
import { stepOther } from '@game/atmosphere/other-world';
import type { GameTime } from '@game/atmosphere/time';
import type { GameEventBus } from '@game/events';
import type { ScreenFx } from '@game/render/screen-fx';
import type { Broadcaster } from './broadcast';
import type { ChapterManager } from './chapters.system';
import type { Narrative } from './narrative';

/**
 * Runs the Midnight Broadcast (P15.5): at `time:midnight` in a chapter with a broadcast whose
 * night's isn't done, it starts; a new chapter (a skip, a dawn) stops one mid-way. Each frame
 * (update, order 83) it steps the broadcaster, eases the Other Kalaghat toward its target and gives
 * the screen its tint; a heard name's blackout is timed here (`blackoutPort`). Debug:
 * `__DS__.broadcast.{start(night?), finish(), abort()}`, `__DS__.state().broadcast` (night, t,
 * heard, other).
 */
export function registerBroadcast(
  scheduler: Scheduler,
  deps: {
    readonly broadcaster: Broadcaster;
    readonly other: OtherWorld;
    readonly screen: () => ScreenFx | null;
    readonly events: GameEventBus;
    readonly time: GameTime;
    readonly chapters: () => ChapterManager | null;
    readonly narrative: Narrative;
    /** Where the blackout is published (the broadcaster's `loseTime` port calls it). */
    readonly blackoutPort: { current: ((minutes: number, seconds: number) => void) | null };
  },
): () => void {
  const { broadcaster, other, events, time, chapters, narrative, blackoutPort } = deps;
  // A heard name's price: the screen to black, the minutes lost at its darkest, back.
  let blackout: { t: number; s: number; minutes: number; jumped: boolean } | null = null;
  let shownOther = 0;
  blackoutPort.current = (minutes, seconds) => {
    blackout = { t: 0, s: seconds, minutes, jumped: false };
  };
  const startFor = (night: number): boolean => {
    const manager = chapters();
    if (!manager) return false;
    const def = manager.def();
    if (!def.broadcast || def.night !== night) return false;
    if (narrative.flag(`flag:n${night}.broadcast-done`)) return false;
    return broadcaster.start(night);
  };
  const removers = [
    events.on('time:midnight', (e) => {
      startFor(e.night);
    }),
    events.on('chapter:started', () => broadcaster.abort()),
    scheduler.register({
      id: 'narrative.broadcast',
      phase: 'update',
      order: 83,
      enabled: true,
      update: (_ctx, dtS) => {
        broadcaster.update(dtS);
        stepOther(other, dtS);
        // The screen's tint follows the town (only on change: the debug panel may set it too).
        if (other.value !== shownOther) {
          shownOther = other.value;
          deps.screen()?.setOther(other.value);
        }
        const b = blackout;
        if (!b) return;
        b.t += dtS;
        const half = b.s / 2;
        // To black, the minutes lost at its darkest, back.
        const k = b.t < half ? b.t / half : Math.max(0, 1 - (b.t - half) / half);
        deps.screen()?.setFade(Math.min(1, k));
        if (!b.jumped && b.t >= half) {
          b.jumped = true;
          time.set(time.clock.minutes + b.minutes);
        }
        if (b.t >= b.s) {
          deps.screen()?.setFade(0);
          blackout = null;
        }
      },
    }),
    exposeDebug('broadcast', {
      start: (night?: number) => startFor(night ?? time.night),
      finish: () => broadcaster.finish(),
      abort: () => broadcaster.abort(),
    }),
    exposeDebugState('broadcast', () => {
      const r = broadcaster.running;
      return {
        night: r?.night ?? null,
        t: r ? Math.round(r.t * 10) / 10 : null,
        heard: r?.heard ?? false,
        other: Math.round(other.value * 100) / 100,
      };
    }),
  ];
  return () => {
    for (const remove of removers) remove();
    broadcaster.abort();
    other.target = 0;
    other.value = 0;
    blackoutPort.current = null;
  };
}
