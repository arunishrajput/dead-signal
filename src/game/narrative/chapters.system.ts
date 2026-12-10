import { FLAG_DEFS } from '@content/narrative/flags';
import type { ChapterDef, ChapterId } from '@content/schemas/narrative.schema';
import { STORY_TUNING } from '@content/tuning/story';
import { parseHhmm } from '@engine/core/clock';
import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { Director } from '@game/ai/director/director';
import type { GameTime } from '@game/atmosphere/time';
import { BROADCAST_HOLD, nightTime } from '@game/atmosphere/time';
import type { GameEventBus } from '@game/events';
import type { PlayerPose } from '@game/player/pose';
import type { StoryStore } from '@game/stores/story.store';
import { chapterNow, inArea, nextChapter, profileFor, skipFlags, skipPlace } from './chapters';
import { evalCondition } from './conditions';
import type { Narrative } from './narrative';

const storyLog = log.logger('narrative');

/** Where a skip lands in a chapter: its start, ten minutes before the hold, at the hold. */
export type ChapterBeat = 'dusk' | 'late' | 'held';
const BEAT_MIN: Readonly<Record<Exclude<ChapterBeat, 'dusk'>, number>> = {
  late: parseHhmm('23:45'),
  held: parseHhmm('23:55'),
};

/** The chapter manager (P15.4) for the rest of the story (the broadcast, debug). */
export type ChapterManager = {
  readonly current: ChapterId;
  def(id?: ChapterId): ChapterDef;
  /** Is the POI open this chapter? */
  poiOpen(poi: string): boolean;
  /** The chapter's broadcast area in world metres, or null. */
  broadcastArea(): { readonly x: number; readonly z: number; readonly r: number } | null;
  /** Jumps to a chapter (and a beat in it), writing the flags the chapters skipped over set. */
  skipTo(id: ChapterId, beat?: ChapterBeat): void;
  update(dtS: number): void;
};

export type ChapterDeps = {
  readonly chapters: readonly ChapterDef[];
  readonly time: GameTime;
  readonly story: StoryStore;
  readonly narrative: Narrative;
  readonly director: Director;
  readonly pose: PlayerPose;
  readonly events: GameEventBus;
  /** The level's POIs (broadcast areas are placed on them). */
  readonly pois: readonly { readonly id: string; readonly position: readonly [number, number] }[];
  /** Show a new game's first card (test builds don't: specs start on a clear screen). */
  readonly firstCard?: boolean;
};

/**
 * The chapter manager (P15.4, GDD §4): the chapter follows the clock's night (the Epilogue once
 * an ending is reached). A new chapter (a new game's first, a dawn's, a skip's) shows its card,
 * gives the Director its profile and creature set and emits `chapter:started` (the autosave
 * listens). At 23:55 the clock holds until the player is inside the chapter's broadcast area (a
 * chapter without a broadcast lets it go at once). When a chapter's `ends` holds, its dawn comes:
 * the world fades to the next chapter's card, the clock jumps to its start (daytime skipped), the
 * card fades back to the world.
 */
export function createChapterManager(deps: ChapterDeps): ChapterManager {
  const { chapters, time, story, narrative, director, pose, events, pois } = deps;
  const T = STORY_TUNING.card;
  const byId = new Map(chapters.map((c) => [c.id, c]));
  const def = (id: ChapterId): ChapterDef => {
    const d = byId.get(id);
    if (!d) throw new Error(`no chapter ${id}`);
    return d;
  };
  const areas = new Map(
    chapters.map((c) => {
      const b = c.broadcast;
      if (!b) return [c.id, null] as const;
      const o = b.poi ? pois.find((p) => p.id === b.poi)?.position : ([0, 0] as const);
      return [c.id, o ? { x: o[0] + b.at[0], z: o[1] + b.at[1], r: b.radiusM } : null] as const;
    }),
  );
  const current = (): ChapterId => chapterNow(time.night, narrative.flag);
  let seq = 0;
  let cardS = 0;
  let force = false;
  /** A dawn under way: the next chapter, and how long the world has been fading to its card. */
  let dawn: { next: ChapterId; t: number } | null = null;

  const showCard = (id: ChapterId, closing: boolean): void => {
    seq += 1;
    cardS = 0;
    story.setState({ card: { chapter: id, seq, closing } });
  };
  const start = (id: ChapterId, skipped: boolean): void => {
    const first = story.getState().chapter === null && !skipped;
    story.setState({ chapter: id });
    director.setProfile(profileFor(def(id)));
    if (story.getState().card?.chapter !== id && (!first || deps.firstCard !== false)) {
      showCard(id, false);
    }
    storyLog.info(`chapter ${id} (night ${time.night})`);
    events.emit('chapter:started', { id, night: time.night, first });
  };
  const jumpTo = (id: ChapterId, minuteOfDay: number): void => {
    time.set(nightTime(def(id).night, minuteOfDay));
  };

  // A loaded game's chapter: no card, no event; the Director takes its profile.
  const loaded = story.getState().chapter;
  if (loaded !== null && loaded === current()) director.setProfile(profileFor(def(loaded)));

  return {
    get current() {
      return current();
    },
    def: (id) => def(id ?? current()),
    poiOpen: (poi) => !def(current()).closed.includes(poi),
    broadcastArea: () => areas.get(current()) ?? null,
    skipTo(id, beat = 'dusk') {
      dawn = null;
      story.setState({ card: null });
      for (const s of skipFlags(chapters, id, FLAG_DEFS)) {
        narrative.setFlag(s.flag as Parameters<Narrative['setFlag']>[0], s.value);
      }
      const d = def(id);
      jumpTo(id, beat === 'dusk' || !d.broadcast ? parseHhmm(d.start) : BEAT_MIN[beat]);
      force = true;
    },
    update(dtS) {
      const card = story.getState().card;
      if (card) {
        cardS += dtS;
        const total = (card.closing ? T.closeS : 0) + T.holdS + T.openS;
        if (cardS >= total && !dawn) story.setState({ card: null });
      }
      const id = current();
      const chapter = def(id);
      // Its dawn: the world fades to the next card, then the clock jumps.
      if (dawn) {
        dawn.t += dtS;
        if (dawn.t >= T.closeS) {
          jumpTo(dawn.next, parseHhmm(def(dawn.next).start));
          dawn = null;
        }
        // The next tick starts the chapter the clock now says, under its card.
        return;
      }
      if (chapter.ends && story.getState().chapter === id) {
        const next = nextChapter(id);
        if (next && evalCondition(chapter.ends, narrative.context())) {
          storyLog.info(`chapter ${id} ends: dawn, then ${next}`);
          events.emit('chapter:ended', { id, next });
          showCard(next, true);
          dawn = { next, t: 0 };
          return;
        }
      }
      if (id !== story.getState().chapter || force) {
        const skipped = force;
        force = false;
        start(id, skipped);
      }
      // The 23:55 hold lets go where the night's broadcast is (or at once without one).
      if (time.clock.holding === BROADCAST_HOLD) {
        const area = areas.get(id) ?? null;
        if (!chapter.broadcast || inArea(area, pose.x, pose.z)) time.clock.release(BROADCAST_HOLD);
      }
    },
  };
}

/**
 * Runs the chapter manager (update, order 78, a few hertz) and adds its debug hooks:
 * `__DS__.skipTo(chapter, beat?, { place? })` (`place`: to the chapter's broadcast), `__DS__.chapters.{current(), poiOpen(id)}`,
 * `__DS__.state().chapter` (id, night, card, broadcast area, inside it, holding).
 */
export function registerChapters(
  scheduler: Scheduler,
  manager: ChapterManager,
  deps: Pick<ChapterDeps, 'story' | 'time' | 'pose' | 'chapters'> & {
    /** Places the player at a POI's marker (a debug skip's `place`). */
    readonly place?: (poi: string) => void;
  },
): () => void {
  const removers = [
    scheduler.register({
      id: 'narrative.chapters',
      phase: 'update',
      order: 78,
      tickHz: STORY_TUNING.chaptersHz,
      enabled: true,
      update: (_ctx, dtS) => manager.update(dtS),
    }),
    exposeDebug(
      'skipTo',
      (id: ChapterId, beat?: ChapterBeat, opts?: { readonly place?: boolean }) => {
        manager.skipTo(id, beat);
        // For the owner's checks (P18.7): where the chapter's scenes play, not where he stands.
        const poi = opts?.place ? skipPlace(deps.chapters, id) : null;
        if (poi) deps.place?.(poi);
      },
    ),
    exposeDebug('chapters', {
      current: () => manager.current,
      poiOpen: (poi: string) => manager.poiOpen(poi),
    }),
    exposeDebugState('chapter', () => {
      const area = manager.broadcastArea();
      return {
        id: manager.current,
        night: deps.time.night,
        started: deps.story.getState().chapter,
        card: deps.story.getState().card,
        broadcast: area,
        inBroadcast: inArea(area, deps.pose.x, deps.pose.z),
        holding: deps.time.clock.holding,
      };
    }),
  ];
  return () => {
    for (const remove of removers) remove();
  };
}
