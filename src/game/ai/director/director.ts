import type { DirectorTuning, Pacing, ScareClass } from '@content/tuning/director';

/**
 * The Horror Director's core (P14.2, GDD §9), pure: tension, the pacing machine (Relax → Build →
 * Peak → Fade), scare selection within budgets and cooldowns, the Chudail's spawns and hints, the
 * adaptive mercy's longer rests and the story's overrides. It only asks (`DirectorRequest`); the
 * system (`DirectorSystem.tsx`) carries the asks out. One per session (GameRoot's, saved).
 */

/** What the Director needs of a scare to choose it (P14.3's `ScareDef` has these and its actions). */
export type ScareOption = {
  readonly id: string;
  readonly class: ScareClass;
  /** A major scare (a jump always is): none within `majorGapS` of another. */
  readonly major: boolean;
  /** Its own cooldown, s (the Director's `repeatS` applies too, whichever is longer). */
  readonly cooldownS: number;
  /** Relative chance among the candidates. */
  readonly weight: number;
  /** Context tags that must all hold (`interior`, `night`, `poi:dhaba`…). */
  readonly requires: readonly string[];
  /** Context tags that rule it out. */
  readonly forbids: readonly string[];
  /** Played only when the story asks for it, never chosen by the Director. */
  readonly storyOnly: boolean;
};

/**
 * What the story allows the Director (P15.4, a chapter's profile and creature set): scares of its
 * own, the story's intensity in its tension, which creatures it may bring.
 */
export type DirectorProfile = {
  readonly scares: boolean;
  readonly story: number;
  /** Its calm's length × this (P18.7: the last night's is half). */
  readonly relaxScale?: number;
  readonly chudail: boolean;
  readonly pishach: boolean;
  readonly nishi: boolean;
};

/** Everything allowed, no story intensity: the Director as it was before chapters. */
export const OPEN_PROFILE: DirectorProfile = {
  scares: true,
  story: 0,
  chudail: true,
  pishach: true,
  nishi: true,
};

/** What the Director reads each tick. */
export type DirectorInputs = {
  /** Fear 0–1 (the heart, rest → max). */
  readonly fear01: number;
  /** Fear's hallucination chance a minute. */
  readonly hallucinationPerMin: number;
  /** The nearest creature in the world, m (Infinity: none). */
  readonly creatureM: number;
  /** A creature is chasing the player. */
  readonly chased: boolean;
  readonly dark: boolean;
  /** At a lit shrine or in a diya's circle: no spawns. */
  readonly safe: boolean;
  /** The creatures' hours (the Chudail's 20:00–04:30). */
  readonly night: boolean;
  /** The story's intensity tag, 0–1. */
  readonly story: number;
  /** No scares now: a menu, a document, a riddle. */
  readonly blocked: boolean;
  /** The adaptive mercy is on (deaths). */
  readonly mercy: boolean;
  /** Deaths in the mercy window. */
  readonly deaths: number;
  /** The context the player is in (scares' `requires` / `forbids`). */
  readonly tags: ReadonlySet<string>;
  /** A Chudail is in the world, and how far from the player, m (Infinity: none). */
  readonly chudailAbroad: boolean;
  readonly chudailM: number;
  /** The navmesh covers the player (spawning needs it). */
  readonly navReady: boolean;
  /** The heart's rate now, BPM (the Nishi's threshold). */
  readonly bpm: number;
  /** No creature near and none chasing (the Nishi comes to the lonely). */
  readonly alone: boolean;
  /** The player is in a Pishach zone on their night and hours (P14.4). */
  readonly pishachZone: boolean;
  /**
   * The player is where the Chudail goes (GDD §8.1: the forest roads, the bazaar's edges, the
   * haveli; not the Pishach's river ground).
   */
  readonly chudailZone: boolean;
  /** A pack is abroad. */
  readonly packAbroad: boolean;
};

export type DirectorRequest =
  | { readonly kind: 'pacing'; readonly from: Pacing; readonly to: Pacing; readonly reason: string }
  | {
      readonly kind: 'scare';
      readonly id: string;
      readonly hallucination: boolean;
      readonly story: boolean;
    }
  | { readonly kind: 'spawn'; readonly creature: 'chudail' | 'pishach' }
  /** Tell the creatures abroad where the player is: roughly (Build), or exactly (Peak). */
  | { readonly kind: 'hint'; readonly precise: boolean }
  /** The threat withdraws (Fade): creatures not chasing leave. */
  | { readonly kind: 'withdraw' }
  /** The navmesh is wanted (a spawn is coming) or no longer. */
  | { readonly kind: 'want-nav'; readonly on: boolean }
  /** A Nishi calls (P14.5, GDD §7.9). */
  | { readonly kind: 'nishi' };

/** The Director's state as saved (sim times on its own clock; null for "never"). */
export type DirectorSave = {
  readonly clockS: number;
  readonly pacing: Pacing;
  readonly stateS: number;
  readonly stateLenS: number;
  readonly lastScareAtS: number | null;
  readonly lastMajorAtS: number | null;
  readonly lastJumpAtS: number | null;
  readonly played: Readonly<Record<string, number>>;
  readonly chudailNextAtS: number;
  /** When the last Nishi was sent (P14.5; absent in older saves). */
  readonly lastNishiAtS?: number | null;
  /** When a pack may come again (P14.4; absent in older saves). */
  readonly packNextAtS?: number;
};

/** Read-only view of the Director (debug, the system). */
export type DirectorView = {
  readonly clockS: number;
  readonly sinceLoadS: number;
  readonly pacing: Pacing;
  readonly stateS: number;
  readonly stateLenS: number;
  readonly tension: number;
  readonly locked: boolean;
  readonly scripted: Pacing | null;
  readonly lastScareAtS: number;
  readonly lastMajorAtS: number;
  readonly lastJumpAtS: number;
  readonly jumpsThisPeak: number;
  readonly nextScareAtS: number;
  readonly wantNav: boolean;
  readonly lastNishiAtS: number;
};

export type Director = {
  readonly view: DirectorView;
  /** One tick of `dt` sim seconds: requests are pushed onto `out` (which isn't cleared). */
  step(inputs: DirectorInputs, dt: number, out: DirectorRequest[]): void;
  /** The story stops the Director (no state changes, no asks) or lets it go. */
  lock(on: boolean): void;
  /** The story holds a pacing state (null: back to the Director's own). */
  script(pacing: Pacing | null): void;
  /** The chapter's profile and creature set (P15.4). */
  setProfile(profile: DirectorProfile): void;
  readonly profile: DirectorProfile;
  /** Scares kept for the story: never chosen by the Director while reserved. */
  reserve(ids: readonly string[]): void;
  release(ids: readonly string[]): void;
  /** The story plays a scare at the next tick that isn't blocked (budgets and cooldowns aside). */
  queue(id: string): void;
  /** A spawn asked for didn't happen (no hidden point): try again soon. */
  spawnFailed(creature?: 'chudail' | 'pishach'): void;
  /**
   * A Nishi called, whoever sent it (the story's scripted calls too): it counts against the
   * Nishi's interval and as a major scare, so the Director never sends one right after another.
   */
  nishiCalled(): void;
  /** When each scare last played (sim s on the Director's clock). */
  playedAt(id: string): number;
  /**
   * Scares that played `agoS` seconds before this Director began (a death's retry starts a new
   * one): they count as played that long ago, for the repeat rule and the jump and major budgets.
   */
  recall(played: Readonly<Record<string, number>>): void;
  save(): DirectorSave;
  load(save: DirectorSave): void;
};

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (e0: number, e1: number, x: number): number => {
  const k = clamp01((x - e0) / (e1 - e0));
  return k * k * (3 - 2 * k);
};
const NEVER = Number.NEGATIVE_INFINITY;

export function createDirector(deps: {
  readonly tuning: DirectorTuning;
  readonly scares: readonly ScareOption[];
  /** Uniform [0, 1). */
  readonly rand: () => number;
}): Director {
  const { tuning: t, scares, rand } = deps;
  const s = t.scares;
  const uniform = (lo: number, hi: number): number => lo + (hi - lo) * rand();
  const view = {
    clockS: 0,
    sinceLoadS: 0,
    pacing: 'relax' as Pacing,
    stateS: 0,
    stateLenS: uniform(t.pacing.relax.minS, t.pacing.relax.maxS),
    tension: 0,
    locked: false,
    scripted: null as Pacing | null,
    lastScareAtS: NEVER,
    lastMajorAtS: NEVER,
    lastJumpAtS: NEVER,
    lastNishiAtS: NEVER,
    jumpsThisPeak: 0,
    nextScareAtS: 0,
    wantNav: false,
  };
  const played = new Map<string, number>();
  const reserved = new Set<string>();
  const storyQueue: string[] = [];
  let earlyPeakS = 0;
  let peakEventDone = false;
  let nextHintAtS = 0;
  let chudailNextAtS = 0;
  let packNextAtS = 0;
  let packWasAbroad = false;
  let wasAbroad = false;
  let mercyNow = false;
  let profile = OPEN_PROFILE;
  const candidates: ScareOption[] = [];

  const scheduleScare = (): void => {
    const gap = s.gapS[view.pacing];
    view.nextScareAtS = gap ? view.clockS + uniform(gap[0], gap[1]) : Number.POSITIVE_INFINITY;
  };

  const enter = (to: Pacing, reason: string, out: DirectorRequest[]): void => {
    const from = view.pacing;
    view.pacing = to;
    view.stateS = 0;
    const len = t.pacing[to];
    view.stateLenS =
      uniform(len.minS, len.maxS) *
      (to === 'relax' && mercyNow ? t.mercy.relaxScale : 1) *
      (to === 'relax' ? (profile.relaxScale ?? 1) : 1);
    earlyPeakS = 0;
    peakEventDone = false;
    view.jumpsThisPeak = 0;
    scheduleScare();
    if (to === 'build') nextHintAtS = view.clockS + t.chudail.hintEveryS / 3;
    out.push({ kind: 'pacing', from, to, reason });
    if (to === 'fade') out.push({ kind: 'withdraw' });
  };

  const allowed = (o: ScareOption, tags: ReadonlySet<string>): boolean => {
    if (o.storyOnly || reserved.has(o.id)) return false;
    for (const tag of o.requires) if (!tags.has(tag)) return false;
    for (const tag of o.forbids) if (tags.has(tag)) return false;
    const last = played.get(o.id) ?? NEVER;
    if (view.clockS - last < Math.max(o.cooldownS, s.repeatS)) return false;
    const major = o.major || o.class === 'jump';
    if (major && view.clockS - view.lastMajorAtS < s.majorGapS) return false;
    if (o.class === 'jump') {
      if (view.pacing !== 'peak' || view.jumpsThisPeak > 0) return false;
      if (view.clockS - view.lastJumpAtS < s.jumpEveryS) return false;
    }
    return true;
  };

  /** A weighted pick among the allowed scares of `classes` (and `only`), or null. */
  const pick = (
    classes: readonly ScareClass[],
    tags: ReadonlySet<string>,
    only: (o: ScareOption) => boolean,
  ): ScareOption | null => {
    candidates.length = 0;
    let total = 0;
    for (const o of scares) {
      if (!classes.includes(o.class) || !only(o) || !allowed(o, tags)) continue;
      candidates.push(o);
      total += o.weight;
    }
    if (candidates.length === 0 || total <= 0) return null;
    let r = rand() * total;
    for (const o of candidates) {
      r -= o.weight;
      if (r < 0) return o;
    }
    return candidates[candidates.length - 1] ?? null;
  };

  const record = (id: string, cls: ScareClass | null, major: boolean): void => {
    played.set(id, view.clockS);
    view.lastScareAtS = view.clockS;
    if (major || cls === 'jump') view.lastMajorAtS = view.clockS;
    if (cls === 'jump') {
      view.lastJumpAtS = view.clockS;
      view.jumpsThisPeak++;
    }
  };

  const emit = (o: ScareOption, hallucination: boolean, out: DirectorRequest[]): void => {
    record(o.id, o.class, o.major);
    out.push({ kind: 'scare', id: o.id, hallucination, story: false });
  };

  const anyScare = (): boolean => true;
  const notJump = (o: ScareOption): boolean => o.class !== 'jump';
  const isJump = (o: ScareOption): boolean => o.class === 'jump';
  const isMajor = (o: ScareOption): boolean => o.major && o.class !== 'jump';
  const APPARITION: readonly ScareClass[] = ['apparition'];

  scheduleScare();
  const director: Director = {
    view,
    step(i, dt, out) {
      view.clockS += dt;
      view.sinceLoadS += dt;
      view.stateS += dt;
      mercyNow = i.mercy;

      // Tension (GDD §9): the heart, a creature near, darkness, the story, the quiet since the
      // last scare, less after deaths.
      const w = t.tension;
      const near = i.creatureM < w.proximityM ? w.proximity * (1 - i.creatureM / w.proximityM) : 0;
      const raw =
        w.fear * i.fear01 +
        near +
        (i.dark ? w.dark : 0) +
        w.story * Math.max(i.story, profile.story) +
        w.quiet * smooth(w.quietFromS, w.quietFullS, view.clockS - view.lastScareAtS) -
        w.deaths * Math.min(1, i.deaths / 2);
      view.tension += (clamp01(raw) - view.tension) * (1 - Math.exp(-dt / w.smoothingS));

      // Her comings and goings: not straight back after she's left.
      if (wasAbroad && !i.chudailAbroad) chudailNextAtS = view.clockS + t.chudail.respawnS;
      wasAbroad = i.chudailAbroad;
      if (packWasAbroad && !i.packAbroad) packNextAtS = view.clockS + t.pishach.respawnS;
      packWasAbroad = i.packAbroad;

      if (view.locked) return;

      const canStory = !i.blocked && view.sinceLoadS >= s.afterLoadS;
      // The Director's own scares, if the chapter's profile allows them.
      const canScare = canStory && profile.scares;
      // The story's scares first, whatever the budgets and the profile.
      if (canStory) {
        for (const id of storyQueue) {
          const o = scares.find((x) => x.id === id);
          record(id, o?.class ?? null, o?.major ?? false);
          out.push({ kind: 'scare', id, hallucination: false, story: true });
        }
        storyQueue.length = 0;
      }

      // Pacing.
      const p = t.pacing;
      if (view.scripted !== null) {
        if (view.pacing !== view.scripted) enter(view.scripted, 'story', out);
      } else if (view.pacing === 'relax') {
        if (i.chased) enter('peak', 'chase', out);
        else if (view.stateS >= view.stateLenS) enter('build', 'time', out);
      } else if (view.pacing === 'build') {
        earlyPeakS = view.tension >= p.earlyPeakTension ? earlyPeakS + dt : 0;
        if (i.chased) enter('peak', 'chase', out);
        else if (earlyPeakS >= p.earlyPeakS) enter('peak', 'tension', out);
        else if (view.stateS >= view.stateLenS) enter('peak', 'time', out);
      } else if (view.pacing === 'peak') {
        const held = i.chased && view.stateS < p.peakWhileChasedMaxS;
        if (view.stateS >= view.stateLenS && !held) enter('fade', i.chased ? 'cap' : 'time', out);
      } else if (view.stateS >= view.stateLenS) {
        enter('relax', 'time', out);
      }

      // Peak's main event: a chase (she's told exactly where), else a jump scare, else a major.
      if (view.pacing === 'peak' && !peakEventDone && view.stateS >= p.peakEventAfterS) {
        peakEventDone = true;
        if (!i.chased) {
          if (i.chudailAbroad) out.push({ kind: 'hint', precise: true });
          else if (canScare) {
            const o = pick(s.classes.peak, i.tags, isJump) ?? pick(s.classes.peak, i.tags, isMajor);
            if (o) emit(o, false, out);
          }
        }
      }

      // The state's own scares at its gaps (jumps only as Peak's event).
      if (canScare && view.clockS >= view.nextScareAtS) {
        const o = pick(s.classes[view.pacing], i.tags, notJump);
        if (o) {
          emit(o, false, out);
          scheduleScare();
        } else {
          view.nextScareAtS = view.clockS + s.retryS;
        }
      }

      // Hallucinations: an apparition that isn't there, at fear's chance a minute.
      if (
        canScare &&
        t.hallucinationStates.includes(view.pacing) &&
        rand() < (i.hallucinationPerMin * dt) / 60
      ) {
        const o = pick(APPARITION, i.tags, anyScare);
        if (o) emit(o, true, out);
      }

      // The Chudail: brought in at night in Build and Peak when she isn't abroad.
      const c = t.chudail;
      // The navmesh is wanted while she or a pack is needed (a little before they can come); a
      // spawn itself waits out its respawn time and a failed try's retry.
      const needed =
        profile.chudail &&
        c.spawnStates.includes(view.pacing) &&
        i.night &&
        i.chudailZone &&
        !i.safe &&
        !i.chudailAbroad &&
        view.sinceLoadS >= s.afterLoadS;
      const pk = t.pishach;
      const packNeeded =
        profile.pishach &&
        pk.spawnStates.includes(view.pacing) &&
        i.pishachZone &&
        !i.safe &&
        !i.packAbroad &&
        view.sinceLoadS >= s.afterLoadS;
      const wantsNav = needed || packNeeded;
      if (wantsNav && !view.wantNav) {
        view.wantNav = true;
        out.push({ kind: 'want-nav', on: true });
      } else if (!wantsNav && view.wantNav) {
        view.wantNav = false;
        out.push({ kind: 'want-nav', on: false });
      }
      if (packNeeded && i.navReady && view.clockS >= packNextAtS) {
        out.push({ kind: 'spawn', creature: 'pishach' });
        packNextAtS = view.clockS + pk.retryS;
      }
      if (needed && i.navReady && view.clockS >= chudailNextAtS) {
        out.push({ kind: 'spawn', creature: 'chudail' });
        chudailNextAtS = view.clockS + c.retryS;
      }
      // In Build she's told roughly where the player is, now and then (stalk behaviour).
      if (view.pacing === 'build' && i.chudailAbroad && view.clockS >= nextHintAtS) {
        nextHintAtS = view.clockS + c.hintEveryS;
        out.push({ kind: 'hint', precise: false });
      }

      // The Nishi (GDD §7.9): to the lonely, in darkness, afraid, not too often; a major scare.
      const n = t.nishi;
      if (
        canScare &&
        profile.nishi &&
        n.states.includes(view.pacing) &&
        i.night &&
        i.dark &&
        !i.safe &&
        i.alone &&
        i.bpm >= n.minBpm &&
        view.clockS - view.lastNishiAtS >= n.everyS &&
        view.clockS - view.lastMajorAtS >= s.majorGapS
      ) {
        view.lastNishiAtS = view.clockS;
        view.lastMajorAtS = view.clockS;
        view.lastScareAtS = view.clockS;
        out.push({ kind: 'nishi' });
      }
    },
    lock(on) {
      view.locked = on;
    },
    script(pacing) {
      view.scripted = pacing;
    },
    setProfile(p) {
      profile = p;
    },
    get profile() {
      return profile;
    },
    reserve(ids) {
      for (const id of ids) reserved.add(id);
    },
    release(ids) {
      for (const id of ids) reserved.delete(id);
    },
    queue(id) {
      storyQueue.push(id);
    },
    spawnFailed(creature = 'chudail') {
      if (creature === 'pishach') packNextAtS = view.clockS + t.pishach.retryS;
      else chudailNextAtS = view.clockS + t.chudail.retryS;
    },
    nishiCalled() {
      view.lastNishiAtS = view.clockS;
      view.lastMajorAtS = view.clockS;
      view.lastScareAtS = view.clockS;
    },
    playedAt: (id) => played.get(id) ?? NEVER,
    recall(agoById) {
      for (const [id, agoS] of Object.entries(agoById)) {
        const at = view.clockS - agoS;
        if (at > (played.get(id) ?? NEVER)) played.set(id, at);
        const o = scares.find((x) => x.id === id);
        if (o?.class === 'jump') view.lastJumpAtS = Math.max(view.lastJumpAtS, at);
        if (o?.major || o?.class === 'jump') view.lastMajorAtS = Math.max(view.lastMajorAtS, at);
      }
    },
    save() {
      const finite = (x: number): number | null => (Number.isFinite(x) ? x : null);
      return {
        clockS: view.clockS,
        pacing: view.pacing,
        stateS: view.stateS,
        stateLenS: view.stateLenS,
        lastScareAtS: finite(view.lastScareAtS),
        lastMajorAtS: finite(view.lastMajorAtS),
        lastJumpAtS: finite(view.lastJumpAtS),
        played: Object.fromEntries(played),
        chudailNextAtS,
        lastNishiAtS: finite(view.lastNishiAtS),
        packNextAtS,
      };
    },
    load(save) {
      view.clockS = save.clockS;
      view.sinceLoadS = 0;
      view.pacing = save.pacing;
      view.stateS = save.stateS;
      view.stateLenS = save.stateLenS;
      view.tension = 0;
      view.lastScareAtS = save.lastScareAtS ?? NEVER;
      view.lastMajorAtS = save.lastMajorAtS ?? NEVER;
      view.lastJumpAtS = save.lastJumpAtS ?? NEVER;
      view.jumpsThisPeak = 0;
      played.clear();
      for (const [id, at] of Object.entries(save.played)) played.set(id, at);
      chudailNextAtS = save.chudailNextAtS;
      view.lastNishiAtS = save.lastNishiAtS ?? NEVER;
      packNextAtS = save.packNextAtS ?? 0;
      packWasAbroad = false;
      wasAbroad = false;
      earlyPeakS = 0;
      peakEventDone = save.pacing === 'peak';
      scheduleScare();
    },
  };
  return director;
}
