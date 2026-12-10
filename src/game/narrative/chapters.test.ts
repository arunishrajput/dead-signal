import { CHAPTERS } from '@content/narrative/chapters';
import { FLAG_DEFS, isFlagKey } from '@content/narrative/flags';
import { SCARES } from '@content/scares/library';
import { en } from '@content/strings/en';
import { DIRECTOR_TUNING } from '@content/tuning/director';
import { STORY_TUNING } from '@content/tuning/story';
import { KALAGHAT } from '@content/world/layout';
import type { DirectorInputs, DirectorRequest } from '@game/ai/director/director';
import { createDirector, OPEN_PROFILE } from '@game/ai/director/director';
import { BROADCAST_HOLD, createGameTime, nightTime } from '@game/atmosphere/time';
import { createGameEvents } from '@game/events';
import { createPlayerPose } from '@game/player/pose';
import { createPlayStores } from '@game/stores/play-stores';
import { describe, expect, it } from 'vitest';
import { chapterNow, profileFor, skipFlags, skipPlace } from './chapters';
import { createChapterManager } from './chapters.system';
import { conditionFlags } from './conditions';
import { createNarrative } from './narrative';

function setup(night = 1, hhmm = '18:30') {
  const events = createGameEvents();
  const time = createGameTime({ events, startHhmm: hhmm });
  time.set(nightTime(night, Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3))));
  const play = createPlayStores();
  const narrative = createNarrative({
    events,
    flags: play.flags,
    inventory: play.inventory,
    journal: play.journal,
    clock: {
      get night() {
        return time.night;
      },
      get minuteOfDay() {
        return time.clock.minuteOfDay;
      },
    },
    chapter: () => chapterNow(time.night, (k) => play.flags.getState()[k]),
  });
  const director = createDirector({ tuning: DIRECTOR_TUNING, scares: SCARES, rand: () => 0.5 });
  const pose = createPlayerPose([-860, 0, -720]);
  const started: { id: string; first: boolean }[] = [];
  events.on('chapter:started', (e) => started.push({ id: e.id, first: e.first }));
  const manager = createChapterManager({
    chapters: CHAPTERS,
    time,
    story: play.story,
    narrative,
    director,
    pose,
    events,
    pois: KALAGHAT.pois,
  });
  const tick = (s = 0.25, n = 1): void => {
    for (let i = 0; i < n; i++) manager.update(s);
  };
  return { events, time, play, narrative, director, pose, manager, started, tick };
}

describe('chapters', () => {
  it('follow the night, and the Epilogue once an ending is reached', () => {
    const flags: Record<string, string> = {};
    const f = (k: string) => flags[k];
    expect([0, 1, 3, 5].map((n) => chapterNow(n, f))).toEqual(['prologue', 'n1', 'n3', 'n5']);
    flags['flag:ending.reached'] = 'a';
    expect(chapterNow(5, f)).toBe('epilogue');
  });

  it('give the Director each night’s profile and creatures (GDD §4)', () => {
    const p = (id: string) => profileFor(CHAPTERS.find((c) => c.id === id) ?? CHAPTERS[0]!);
    expect(p('prologue')).toEqual({
      scares: false,
      story: 0,
      relaxScale: 1,
      chudail: false,
      pishach: false,
      nishi: false,
    });
    expect(p('n1')).toMatchObject({ scares: true, chudail: true, pishach: false, nishi: false });
    expect(p('n2')).toMatchObject({ chudail: true, pishach: true, nishi: true });
    // P18.7 (the owner): the Chudail roams the town on Night 4; the last night builds pressure.
    expect(p('n4')).toMatchObject({ chudail: true, pishach: true, story: 0.7 });
    expect(p('n5')).toMatchObject({ chudail: true, story: 1, relaxScale: 0.5 });
  });

  it('a skip sets what earlier chapters set and clears the rest', () => {
    const to = (id: 'n3' | 'n1') =>
      Object.fromEntries(skipFlags(CHAPTERS, id, FLAG_DEFS).map((s) => [s.flag, s.value]));
    const n3 = to('n3');
    expect(n3).toMatchObject({
      'flag:prologue.done': true,
      'flag:n1.riddle-done': true,
      'flag:n2.broadcast-done': true,
      'flag:n3.riddle-done': false,
      'flag:n5.final-answer': '',
    });
    expect(to('n1')['flag:n2.riddle-done']).toBe(false);
  });

  it('content: every chapter has its card, names declared flags and real POIs', () => {
    const pois = new Set(KALAGHAT.pois.map((p) => p.id));
    for (const c of CHAPTERS) {
      expect(en.story.chapters).toHaveProperty([c.id]);
      for (const s of c.skips) expect(isFlagKey(s.flag), s.flag).toBe(true);
      if (c.ends) for (const k of conditionFlags(c.ends)) expect(isFlagKey(k), k).toBe(true);
      if (c.broadcast?.poi) expect(pois.has(c.broadcast.poi), c.broadcast.poi).toBe(true);
      for (const poi of c.closed) expect(pois.has(poi), poi).toBe(true);
    }
  });
});

describe('the chapter manager', () => {
  it('starts a new game’s chapter with its card and profile, not as an autosave', () => {
    const h = setup(1);
    h.tick();
    expect(h.started).toEqual([{ id: 'n1', first: true }]);
    expect(h.play.story.getState()).toMatchObject({
      chapter: 'n1',
      card: { chapter: 'n1', closing: false },
    });
    expect(h.director.profile).toMatchObject({ chudail: true, nishi: false });
    const { holdS, openS } = STORY_TUNING.card;
    h.tick(0.25, Math.ceil((holdS + openS) / 0.25) + 1);
    expect(h.play.story.getState().card).toBeNull();
  });

  it('holds 23:55 until the player stands in the night’s broadcast area', () => {
    const h = setup(1, '23:54');
    h.tick();
    h.time.tick(10); // 5 game minutes: to the hold
    expect(h.time.clock.holding).toBe(BROADCAST_HOLD);
    h.tick();
    expect(h.time.clock.holding).toBe(BROADCAST_HOLD); // at the dhaba: far from the chowk
    h.pose.x = 5;
    h.pose.z = 5;
    h.tick();
    expect(h.time.clock.holding).toBeNull();
  });

  it('the Prologue has no broadcast: its hold lets go at once', () => {
    const h = setup(0, '23:54');
    h.tick();
    h.time.tick(10);
    h.tick();
    expect(h.time.clock.holding).toBeNull();
  });

  it('a chapter’s end brings its dawn: the next card, then the clock at the next night’s start', () => {
    const h = setup(1, '23:50');
    h.tick();
    h.narrative.setFlag('flag:n1.riddle-done');
    h.tick();
    expect(h.play.story.getState().card).toMatchObject({ chapter: 'n2', closing: true });
    expect(h.time.night).toBe(1);
    h.tick(0.25, Math.ceil(STORY_TUNING.card.closeS / 0.25) + 1);
    expect(h.time.night).toBe(2);
    expect(h.time.clock.minuteOfDay).toBe(18 * 60 + 30);
    expect(h.started.map((s) => s.id)).toEqual(['n1', 'n2']);
    expect(h.started[1]?.first).toBe(false);
    expect(h.director.profile).toMatchObject({ pishach: true, nishi: true });
  });

  it('skips to any chapter and beat, the card showing', () => {
    const h = setup(1);
    h.tick();
    h.manager.skipTo('n4', 'held');
    h.tick();
    expect(h.manager.current).toBe('n4');
    expect(h.time.clock.minuteOfDay).toBe(23 * 60 + 55);
    expect(h.time.clock.holding).toBe(BROADCAST_HOLD);
    expect(h.play.flags.getState()['flag:n3.riddle-done']).toBe(true);
    h.manager.skipTo('epilogue');
    h.tick();
    expect(h.manager.current).toBe('epilogue');
    expect(h.play.story.getState().card?.chapter).toBe('epilogue');
    h.manager.skipTo('prologue');
    h.tick();
    expect(h.manager.current).toBe('prologue');
    expect(h.play.flags.getState()['flag:ending.reached']).toBe('');
    expect(h.started.map((s) => s.id)).toEqual(['n1', 'n4', 'epilogue', 'prologue']);
  });
});

describe('the Director’s profile', () => {
  const inputs: DirectorInputs = {
    fear01: 0.9,
    hallucinationPerMin: 0,
    creatureM: Number.POSITIVE_INFINITY,
    chased: false,
    dark: true,
    safe: false,
    night: true,
    story: 0,
    blocked: false,
    mercy: false,
    deaths: 0,
    tags: new Set(['night', 'dark', 'outdoors']),
    chudailAbroad: false,
    chudailM: Number.POSITIVE_INFINITY,
    navReady: true,
    bpm: 140,
    alone: true,
    pishachZone: false,
    chudailZone: true,
    packAbroad: false,
  };
  /** 30 sim minutes at 2 Hz; the kinds of request made. */
  const kinds = (profile = OPEN_PROFILE) => {
    const d = createDirector({ tuning: DIRECTOR_TUNING, scares: SCARES, rand: () => 0.3 });
    d.setProfile(profile);
    const out: DirectorRequest[] = [];
    for (let i = 0; i < 3600; i++) d.step(inputs, 0.5, out);
    return new Set(out.map((r) => (r.kind === 'spawn' ? `spawn:${r.creature}` : r.kind)));
  };

  it('a quiet profile asks for nothing of its own; creature sets gate spawns and the Nishi', () => {
    const open = kinds();
    expect(open.has('spawn:chudail')).toBe(true);
    expect(open.has('nishi')).toBe(true);
    expect(open.has('scare')).toBe(true);
    const quiet = kinds({ scares: false, story: 0, chudail: false, pishach: false, nishi: false });
    expect(
      [...quiet].filter((k) => k === 'scare' || k === 'nishi' || k.startsWith('spawn')),
    ).toEqual([]);
    const n1 = kinds({ ...OPEN_PROFILE, pishach: false, nishi: false });
    expect(n1.has('spawn:chudail')).toBe(true);
    expect(n1.has('nishi')).toBe(false);
  });
});

describe("a debug skip's place (P18.7)", () => {
  it("is the chapter's broadcast, the last one before it without, none before any", () => {
    expect(skipPlace(CHAPTERS, 'prologue')).toBeNull();
    expect(skipPlace(CHAPTERS, 'n1')).toBe('poi:bazaar');
    expect(skipPlace(CHAPTERS, 'n4')).toBe('poi:kaal-ghat');
    expect(skipPlace(CHAPTERS, 'epilogue')).toBe('poi:relay-station');
  });
});
