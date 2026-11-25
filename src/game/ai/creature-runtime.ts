import type { CreatureKindTuning } from '@content/creatures/kind';
import type { CreaturesTuning } from '@content/tuning/creatures';
import { HIDING_TUNING } from '@content/tuning/hiding';
import type { LodCandidate } from '@engine/ai/lod';
import { updateLods } from '@engine/ai/lod';
import {
  hearingStrength,
  inCone,
  lightExposure,
  sightRangeM,
  sightWeight,
} from '@engine/ai/perception';
import type { MoverTuning } from '@engine/ai/steering';
import { clearPath, setPath, stepMover } from '@engine/ai/steering';
import type { WaypointGraph } from '@engine/ai/waypoint-graph';
import { travel } from '@engine/ai/waypoint-graph';
import type { Scheduler } from '@engine/core/scheduler';
import type { NavQuery, NavVec3 } from '@engine/nav/nav-query';
import type { DespawnReason, GameEventBus, Vec3 } from '@game/events';
import type { Warded, Wards } from '@game/protections/wards';
import type {
  CreatureBrain,
  CreatureKind,
  CreatureSim,
  CreatureWorld,
  HideSpotRef,
  PlayerView,
  StunCause,
} from './creature';
import { createCreatureSim, createPlayerView } from './creature';
import type { PlayerHabits } from './habits';
import { remember, updateAwareness } from './memory';

/** A line-of-sight test: true when the segment between the points is blocked by the static world. */
export type SightBlocked = (
  ax: number,
  ay: number,
  az: number,
  bx: number,
  by: number,
  bz: number,
) => boolean;

/** Doors as the creatures use them (the door registry's subset). */
export type CreatureDoors = {
  state(id: string): string | null;
  use(id: string, from?: { readonly x: number; readonly z: number }): unknown;
};

export type CreatureRuntimeDeps = {
  readonly scheduler: Scheduler;
  readonly events: GameEventBus;
  readonly nav: NavQuery;
  readonly blocked: SightBlocked;
  readonly pose: {
    readonly x: number;
    readonly y: number;
    readonly z: number;
    readonly yawRad: number;
    readonly eyeM: number;
    readonly crouched: boolean;
  };
  readonly torchOn: () => boolean;
  /** The focus beam is held (P14.2b: the Pishach freeze in it). */
  readonly torchFocused?: () => boolean;
  /** Moonlight and the like, 0–1 (the player's light without the torch or lamps). */
  readonly ambientLight: () => number;
  /** The game hour, 0–24. */
  readonly hour: () => number;
  readonly habits: PlayerHabits;
  readonly hideSpots: {
    readonly hidden: HideSpotRef | null;
    near(x: number, z: number, radiusM: number, out: HideSpotRef[]): number;
    leave(pulled?: boolean): void;
    /** P14.7: peeking out of the spot (seen close up). */
    readonly view?: { readonly exposed: boolean };
  };
  readonly wards: Wards | null;
  readonly doors: () => CreatureDoors | null;
  readonly gentle: () => boolean;
  /** The Director's mercy (P14.2): chases slowed by `chaseScale` (1: none). */
  readonly mercyChaseScale?: () => number;
  readonly rand: () => number;
  readonly tuning: CreaturesTuning;
  /** Each kind's tuning, wards, iron and brain (`kinds.ts`). */
  readonly kinds: CreatureKinds;
  /** A wound (GDD §7.7): the Pishach's first hit wounds, a second while wounded kills. */
  readonly wound?: { readonly wounded: boolean; wound(by: string): void };
  /** The roads' waypoint graph for Far creatures (open world), or null (they go straight). */
  readonly roads?: WaypointGraph | null;
  /**
   * A kind whose catch lets the player go now (P17.1, GDD §8.1: Kamini pacified "catches, screams,
   * and releases you"): it screams, then withdraws instead of killing.
   */
  readonly spares?: (kind: CreatureKind) => boolean;
};

/** What the runtime needs of a creature kind (P14.2b; built by `kinds.ts`). */
export type CreatureKindDef = {
  readonly kind: CreatureKind;
  readonly tuning: CreatureKindTuning;
  /** Who a ward must hold back to hold it back. */
  readonly warded: Warded;
  /** A nail brandished within this repels it (GDD §7.6); null: iron does nothing to it. */
  readonly ironM: number | null;
  createBrain(
    sim: CreatureSim,
    world: CreatureWorld,
    onState: (from: string, to: string, reason: string) => void,
  ): CreatureBrain;
};
export type CreatureKinds = { readonly [K in CreatureKind]: CreatureKindDef };

/**
 * A kind's mover tuning with run and sprint × `scale` (gentle mode, the Director's mercy, or
 * both multiplied).
 */
export function scaledMover(t: CreatureKindTuning, scale: number): MoverTuning {
  const s = t.mover.speedsMps;
  return { ...t.mover, speedsMps: { ...s, run: s.run * scale, sprint: s.sprint * scale } };
}

/** A kind's mover tuning with every speed × `scale` (a creature's own slowing, P14.2b). */
function scaledMoverAll(t: CreatureKindTuning, scale: number): MoverTuning {
  const s = t.mover.speedsMps;
  return {
    ...t.mover,
    speedsMps: {
      still: 0,
      creep: s.creep * scale,
      walk: s.walk * scale,
      run: s.run * scale,
      sprint: s.sprint * scale,
    },
  };
}

/** One creature in play: its sim, its brain, its kind. */
type Creature = {
  readonly sim: CreatureSim;
  readonly def: CreatureKindDef;
  readonly brain: CreatureBrain;
  readonly lod: LodCandidate & { distanceM: number; engaged: boolean };
  /** Perception's stagger: the next tick time. */
  nextPerceiveS: number;
  nextThinkS: number;
  /** Noises heard since the last perception tick (strongest kept). */
  heardStrength: number;
  heardAt: Vec3 | null;
  /** The loudest noise since the last tick came from the player hiding (their breath, a gasp). */
  heardHidden: boolean;
  lastSawAtS: number;
  /** Ground snap scratch. */
  readonly ground: NavVec3;
};

export type CreatureRuntime = {
  /** Spawns a creature near (`at`) or out of the player's sight on the navmesh; null if no place. */
  spawn(kind: CreatureKind, at?: Vec3): CreatureSim | null;
  despawn(id: string, reason: DespawnReason): void;
  /** Iron, a bell, a debug call: drives the creature off. */
  repel(id: string, by: 'iron' | 'bell' | 'ward' | 'debug'): void;
  /**
   * The Director's hint (P14.2): creatures not already hunting are told the player is at
   * (x, y, z) and made suspicious (`alerted`: nearly alerted, so they hurry); returns how many.
   */
  hint(x: number, y: number, z: number, alerted: boolean): number;
  /** The Director's Fade: creatures not hunting slip away; returns how many went. */
  withdraw(): number;
  /** Holds a creature where it stands for `seconds` (a bell, the focus beam on a Pishach). */
  stun(id: string, seconds: number, by: StunCause): boolean;
  /** Stuns every creature within `radiusM` of (x, z) (a temple bell); returns how many. */
  stunNear(x: number, z: number, radiusM: number, seconds: number, by: StunCause): number;
  /** A nail held up (GDD §7.6): repels a near Chudail within reach of it; true if one was. */
  brandishIron(): boolean;
  get(id: string): CreatureSim | undefined;
  list(): readonly CreatureSim[];
  /** Sim seconds the runtime has run (stops while paused). */
  readonly nowS: number;
  readonly player: PlayerView;
  dispose(): void;
};

export type { StunCause } from './creature';

/**
 * The creatures in play (ARCHITECTURE §15; P13.6–P13.7): spawning out of sight on the navmesh,
 * AI LOD (near / far / dormant), perception (10 Hz, staggered: sight cones with line-of-sight rays,
 * hearing from `noise:emitted` with an occlusion ray, awareness), brains (10 Hz) and locomotion
 * (every frame: path following, ground snap on the navmesh, doors at links, wards). Registered
 * systems (`update` phase): `ai.view` (−5), `ai.lod` (−4), `ai.perception` (−3), `ai.brain` (−2),
 * `ai.locomotion` (−1); all stop while paused.
 */
export function createCreatureRuntime(deps: CreatureRuntimeDeps): CreatureRuntime {
  const { scheduler, events, nav, tuning: T, kinds } = deps;
  const creatures = new Map<string, Creature>();
  const sims: CreatureSim[] = [];
  const player = createPlayerView();
  // Each kind's movers: normal, gentle, and with the Director's mercy (× its scale), alone and
  // with gentle mode; the mercy's are rebuilt if its scale changes.
  type Movers = {
    readonly normal: MoverTuning;
    readonly soft: MoverTuning;
    scale: number;
    mercy: MoverTuning;
    mercySoft: MoverTuning;
  };
  const movers = new Map<CreatureKind, Movers>();
  for (const def of Object.values(kinds)) {
    const t = def.tuning;
    const soft = scaledMover(t, t.gentleChaseScale);
    movers.set(def.kind, { normal: t.mover, soft, scale: 1, mercy: t.mover, mercySoft: soft });
  }
  /** A creature's own slowing (`sim.speedScale`) on top: cached per kind and scale. */
  const ownScaled = new Map<string, MoverTuning>();
  const moverFor = (def: CreatureKindDef, sim: CreatureSim): MoverTuning => {
    const own = sim.speedScale;
    if (own !== 1) {
      const all =
        own * (deps.mercyChaseScale?.() ?? 1) * (deps.gentle() ? def.tuning.gentleChaseScale : 1);
      const key = `${def.kind}:${all.toFixed(3)}`;
      let t = ownScaled.get(key);
      if (!t) {
        t = scaledMoverAll(def.tuning, all);
        ownScaled.set(key, t);
      }
      return t;
    }
    const m = movers.get(def.kind);
    if (!m) return def.tuning.mover;
    const scale = deps.mercyChaseScale?.() ?? 1;
    if (scale !== m.scale) {
      m.scale = scale;
      m.mercy = scaledMover(def.tuning, scale);
      m.mercySoft = scaledMover(def.tuning, scale * def.tuning.gentleChaseScale);
    }
    if (scale === 1) return deps.gentle() ? m.soft : m.normal;
    return deps.gentle() ? m.mercySoft : m.mercy;
  };
  let nowS = 0;
  let next = 1;
  let caughtAtS = -1;
  let spared = false;
  const candidates: LodCandidate[] = [];
  /** Reused each tick: the creatures to step (a despawn mid-loop leaves the map, not this). */
  const stepping: Creature[] = [];
  const v3 = { x: 0, y: 0, z: 0 };
  const v3b = { x: 0, y: 0, z: 0 };
  const eye = { x: 0, y: 0, z: 0 };
  const target = { x: 0, y: 0, z: 0 };
  const snapshot = (): Creature[] => {
    stepping.length = 0;
    for (const c of creatures.values()) stepping.push(c);
    return stepping;
  };

  const refreshList = (): void => {
    sims.length = 0;
    candidates.length = 0;
    for (const c of creatures.values()) {
      sims.push(c.sim);
      candidates.push(c.lod);
    }
  };

  // --- the world the brains see --------------------------------------------------------------
  const world: CreatureWorld = {
    player,
    habits: deps.habits,
    nowS: () => nowS,
    hour: deps.hour,
    rand: deps.rand,
    pathTo(sim, x, y, z) {
      v3.x = sim.mover.x;
      v3.y = sim.mover.y;
      v3.z = sim.mover.z;
      v3b.x = x;
      v3b.y = y;
      v3b.z = z;
      const result = nav.path(v3, v3b, sim.mover.capacity);
      if (!result || result.points.length === 0) {
        clearPath(sim.mover);
        return false;
      }
      setPath(sim.mover, result.points);
      sim.waitingLink = null;
      return !result.partial;
    },
    pointNear(x, y, z, radiusM, out) {
      v3.x = x;
      v3.y = y;
      v3.z = z;
      if (nav.randomAround(v3, radiusM, deps.rand, out)) return true;
      return nav.closest(v3, out, radiusM);
    },
    hideSpotsNear: (x, z, r, out) => deps.hideSpots.near(x, z, r, out),
    cry(sim, x, y, z) {
      events.emit('creature:lured', { id: sim.id, pos: { x, y, z } });
    },
    searched(sim, spot, found) {
      events.emit('creature:searched', { id: sim.id, spotId: spot.id, found });
      if (found) deps.hideSpots.leave(true);
    },
    catchPlayer(sim) {
      if (!player.alive) return;
      player.alive = false;
      const t = kinds[sim.kind].tuning;
      caughtAtS = nowS + t.catch.screamS;
      catcher = sim;
      spared = deps.spares?.(sim.kind) ?? false;
      const m = sim.mover;
      events.emit('creature:caught', {
        id: sim.id,
        kind: sim.kind,
        pos: { x: m.x, y: m.y + t.eyeM, z: m.z },
        ...(spared ? { spared: true } : {}),
      });
      events.emit('scare:triggered', { scareId: `${sim.kind}:catch` });
    },
    hitPlayer(sim) {
      if (!player.alive || nowS < sim.stunnedUntilS) return 'none';
      if (player.wounded || !deps.wound) {
        world.catchPlayer(sim);
        return 'killed';
      }
      deps.wound.wound(sim.id);
      player.wounded = true;
      return 'wounded';
    },
    despawn(sim, reason) {
      despawn(sim.id, reason);
    },
    warded: (sim, x, z) => deps.wards?.inside(x, z, kinds[sim.kind].warded) ?? false,
    stun(sim, seconds, by) {
      const c = creatures.get(sim.id);
      if (c) stunOne(c, seconds, by);
    },
  };
  let catcher: CreatureSim | null = null;

  const despawn = (id: string, reason: DespawnReason): void => {
    const c = creatures.get(id);
    if (!c) return;
    creatures.delete(id);
    refreshList();
    events.emit('creature:despawned', { id, kind: c.sim.kind, reason });
  };

  /** A place out of the player's sight, at least `minDistanceM` away, on the navmesh. */
  const spawnPoint = (out: NavVec3, eyeM: number): boolean => {
    const s = T.spawn;
    v3.x = player.x;
    v3.y = player.y;
    v3.z = player.z;
    eye.x = player.x;
    eye.y = player.y + player.eyeM;
    eye.z = player.z;
    for (let i = 0; i < s.attempts; i++) {
      if (!nav.randomAround(v3, s.maxDistanceM, deps.rand, out)) continue;
      const d = Math.hypot(out.x - player.x, out.z - player.z);
      if (d < s.minDistanceM) continue;
      const seen =
        inCone(eye, player.yawRad, out, s.viewConeDeg) &&
        !deps.blocked(eye.x, eye.y, eye.z, out.x, out.y + eyeM, out.z);
      if (!seen) return true;
    }
    return false;
  };

  const spawn = (kind: CreatureKind, at?: Vec3): CreatureSim | null => {
    const def = kinds[kind];
    const out = { x: 0, y: 0, z: 0 };
    if (at) {
      v3.x = at.x;
      v3.y = at.y;
      v3.z = at.z;
      if (!nav.closest(v3, out, T.spawn.maxDistanceM)) {
        out.x = at.x;
        out.y = at.y;
        out.z = at.z;
      }
    } else if (!spawnPoint(out, def.tuning.eyeM)) {
      return null;
    }
    const id = `creature:${kind}-${next++}`;
    const sim = createCreatureSim(id, kind);
    sim.mover.x = out.x;
    sim.mover.y = out.y;
    sim.mover.z = out.z;
    sim.mover.yawRad = Math.atan2(-(player.x - out.x), -(player.z - out.z));
    sim.lod = 'near';
    const brain = def.createBrain(sim, world, (from, to, reason) => {
      events.emit('creature:state-changed', { id, kind, from, to, reason });
    });
    const creature: Creature = {
      sim,
      def,
      brain,
      lod: { distanceM: 0, engaged: false, current: 'near', next: 'near' },
      nextPerceiveS: nowS + (creatures.size * 0.37) / T.perceptionHz,
      nextThinkS: nowS,
      heardStrength: 0,
      heardAt: null,
      heardHidden: false,
      lastSawAtS: Number.NEGATIVE_INFINITY,
      ground: { x: 0, y: 0, z: 0 },
    };
    creatures.set(id, creature);
    refreshList();
    events.emit('creature:spawned', { id, kind, pos: { x: out.x, y: out.y, z: out.z } });
    return sim;
  };

  // --- systems ------------------------------------------------------------------------------
  const refreshPlayer = (): void => {
    const p = deps.pose;
    player.x = p.x;
    player.y = p.y;
    player.z = p.z;
    player.yawRad = p.yawRad;
    player.eyeM = p.eyeM;
    player.crouched = p.crouched;
    player.hidden = deps.hideSpots.hidden;
    player.torchLit = deps.torchOn();
    player.torchFocused = player.torchLit && (deps.torchFocused?.() ?? false);
    player.wounded = deps.wound?.wounded ?? false;
    player.peeking = player.hidden !== null && (deps.hideSpots.view?.exposed ?? false);
    player.light01 = lightExposure({
      torchOn: player.torchLit,
      lamps: NO_LAMPS,
      ambient01: deps.ambientLight(),
    });
  };

  const perceive = (c: Creature, dtS: number): void => {
    const sim = c.sim;
    const m = sim.mover;
    const C = c.def.tuning;
    const eyeY = m.y + (sim.gait === 'crawl' ? C.crawlEyeM : C.eyeM);
    let sight = 0;
    let rays = T.raysPerTick;
    // Hidden is unseen, unless peeking out close by (P14.7).
    const peekSeen =
      player.peeking && Math.hypot(player.x - m.x, player.z - m.z) <= HIDING_TUNING.peek.exposedM;
    if (player.alive && (player.hidden === null || peekSeen)) {
      eye.x = m.x;
      eye.y = eyeY;
      eye.z = m.z;
      target.x = player.x;
      target.y = player.y + player.eyeM;
      target.z = player.z;
      const range = sightRangeM(C.sight, { light01: player.light01, crouched: player.crouched });
      const w = sightWeight(C.sight, C.awareness, eye, m.yawRad, target, range);
      if (w > 0) {
        let clear = rays-- > 0 && !deps.blocked(eye.x, eye.y, eye.z, target.x, target.y, target.z);
        if (!clear && rays-- > 0) {
          // The eye is hidden (a low wall, a branch): the chest might not be.
          const chestY = player.y + player.eyeM * 0.6;
          clear = !deps.blocked(eye.x, eye.y, eye.z, target.x, chestY, target.z);
        }
        if (clear) sight = w;
      }
    }
    let heard = 0;
    if (c.heardAt && c.heardStrength > 0) {
      const at = c.heardAt;
      const d = Math.hypot(at.x - m.x, at.y - eyeY, at.z - m.z);
      const radius = c.heardStrength;
      const occluded =
        rays-- > 0 && d < radius * C.hearing.radiusScale
          ? deps.blocked(m.x, eyeY, m.z, at.x, at.y + 0.5, at.z)
          : false;
      heard = hearingStrength(C.hearing, radius, d, occluded ? 1 : 0, 1);
      if (heard > 0) remember(sim.memory, 'heard', at.x, at.y, at.z, nowS);
      // Breathing (or a gasp) from a hide spot gives the spot away: searched for sure (P14.7).
      if (heard > 0 && c.heardHidden && player.hidden) {
        sim.memory.seenEntering.set(player.hidden.id, nowS);
      }
    }
    c.heardAt = null;
    c.heardStrength = 0;
    c.heardHidden = false;
    sim.seesPlayer = sight > 0;
    sim.sight = sight;
    sim.heard = heard;
    if (sight > 0) {
      c.lastSawAtS = nowS;
      remember(sim.memory, 'seen', player.x, player.y, player.z, nowS);
    }
    updateAwareness(sim.memory, C.awareness, sight, heard, dtS);
  };

  const groundSnap = (c: Creature): void => {
    const m = c.sim.mover;
    v3.x = m.x;
    v3.y = m.y;
    v3.z = m.z;
    if (nav.closest(v3, c.ground, T.groundSearchM)) m.y = c.ground.y;
  };

  const locomote = (c: Creature, dtS: number): void => {
    const sim = c.sim;
    const m = sim.mover;
    if (nowS < sim.holdUntilS) return;
    if (sim.waitingLink) {
      // At a door: opens it if it's shut, waits for the swing, then goes through.
      const doors = deps.doors();
      const state = doors?.state(sim.waitingLink) ?? 'open';
      if (state === 'locked') {
        sim.waitingLink = null;
        clearPath(m);
        return;
      }
      if (state === 'closed') {
        doors?.use(sim.waitingLink, { x: m.x, z: m.z });
        sim.holdUntilS = nowS + 0.6;
        return;
      }
      if (state === 'opening' || state === 'closing') return;
      sim.waitingLink = null;
    }
    const x0 = m.x;
    const z0 = m.z;
    const link = stepMover(moverFor(c.def, sim), m, dtS);
    if (deps.wards?.crosses(x0, z0, m.x, m.z, c.def.warded)) {
      // A nailed threshold (GDD §7.6): she can't pass; she stands at it.
      m.x = x0;
      m.z = z0;
      m.speedMps = 0;
      sim.holdUntilS = nowS + 0.5;
      return;
    }
    if (link) sim.waitingLink = link;
    groundSnap(c);
  };

  const removers = [
    events.on('noise:emitted', (noise) => {
      if (noise.source === 'creature') return;
      for (const c of creatures.values()) {
        if (noise.radius > c.heardStrength) {
          c.heardStrength = noise.radius;
          c.heardAt = noise.pos;
          c.heardHidden = noise.source === 'player' && player.hidden !== null;
        }
      }
    }),
    // She saw the player get in: that spot is searched for sure (GDD §7.5).
    events.on('hide:entered', (e) => {
      for (const c of creatures.values()) {
        if (nowS - c.lastSawAtS <= 0.6) c.sim.memory.seenEntering.set(e.spotId, nowS);
      }
    }),
    scheduler.register({
      id: 'ai.view',
      phase: 'update',
      order: -5,
      enabled: true,
      update: (_ctx, dtS) => {
        nowS += dtS;
        refreshPlayer();
        if (caughtAtS >= 0 && nowS >= caughtAtS && spared) {
          // Spared (P17.1): she screamed in his face; now she's gone and he lives.
          caughtAtS = -1;
          spared = false;
          player.alive = true;
          if (catcher) despawn(catcher.id, 'repelled');
          catcher = null;
        } else if (caughtAtS >= 0 && nowS >= caughtAtS) {
          caughtAtS = -1;
          const cause = catcher?.kind ?? 'creature';
          const m = catcher?.mover;
          events.emit('player:died', {
            cause,
            pos: { x: player.x, y: player.y, z: player.z },
            ...(m ? { from: { x: m.x, y: m.y, z: m.z } } : {}),
          });
        }
      },
    }),
    scheduler.register({
      id: 'ai.lod',
      phase: 'update',
      order: -4,
      enabled: true,
      tickHz: 2,
      update: () => {
        for (const c of creatures.values()) {
          const m = c.sim.mover;
          c.lod.distanceM = Math.hypot(m.x - player.x, m.z - player.z);
          c.lod.engaged = c.sim.state === 'chase' || c.sim.state === 'search';
        }
        updateLods(T.lod, candidates);
        for (const c of snapshot()) {
          c.lod.current = c.lod.next;
          c.sim.lod = c.lod.next;
          if (c.lod.next === 'dormant') despawn(c.sim.id, 'dormant');
        }
      },
    }),
    scheduler.register({
      id: 'ai.perception',
      phase: 'update',
      order: -3,
      enabled: true,
      update: () => {
        const period = 1 / T.perceptionHz;
        for (const c of creatures.values()) {
          if (c.sim.lod !== 'near' || nowS < c.nextPerceiveS) continue;
          c.nextPerceiveS += period;
          if (c.nextPerceiveS < nowS) c.nextPerceiveS = nowS + period;
          perceive(c, period);
        }
      },
    }),
    scheduler.register({
      id: 'ai.brain',
      phase: 'update',
      order: -2,
      enabled: true,
      update: () => {
        const period = 1 / T.brainHz;
        for (const c of snapshot()) {
          if (c.sim.lod === 'dormant' || nowS < c.nextThinkS) continue;
          c.nextThinkS += period;
          if (c.nextThinkS < nowS) c.nextThinkS = nowS + period;
          c.brain.tick(period);
        }
      },
    }),
    scheduler.register({
      id: 'ai.locomotion',
      phase: 'update',
      order: -1,
      enabled: true,
      update: (_ctx, dtS) => {
        for (const c of creatures.values()) {
          if (c.sim.lod === 'near') locomote(c, dtS);
          else if (c.sim.lod === 'far') farMove(c, dtS);
        }
      },
    }),
  ];

  /** Held where it stands (a bell's ring, the focus beam): no steps, no action, for `seconds`. */
  const stunOne = (c: Creature, seconds: number, by: StunCause): void => {
    const sim = c.sim;
    sim.holdUntilS = Math.max(sim.holdUntilS, nowS + seconds);
    sim.stunnedUntilS = Math.max(sim.stunnedUntilS, nowS + seconds);
    sim.mover.speedMps = 0;
    sim.action = 'none';
    events.emit('creature:stunned', { id: sim.id, kind: sim.kind, by, seconds });
  };

  /**
   * Far (60–250 m): no body, no physics, no perception. She closes on the player's area at the
   * far speed along the roads' waypoint graph (P13.6: from the node nearest her to the one nearest
   * the player, re-routed when the player's nearest node changes), or straight where there is no
   * graph. Her height follows the navmesh where it has tiles.
   */
  const farTarget = { x: 0, z: 0 };
  const farMove = (c: Creature, dtS: number): void => {
    const m = c.sim.mover;
    const far = c.sim.far;
    const g = deps.roads;
    if (g && g.size > 1) {
      const goal = g.nearest(player.x, player.z);
      const last = far.count > 0 ? (far.route[far.count - 1] as number) : -1;
      if (far.count === 0 || last !== goal) {
        far.count = g.route(g.nearest(m.x, m.z), goal, far.route);
        far.progressM = 0;
      }
      if (far.count > 1) {
        far.progressM += T.farSpeedMps * dtS;
        const done = travel(g, far.route, far.count, far.progressM, farTarget).done;
        const dx = farTarget.x - m.x;
        const dz = farTarget.z - m.z;
        if (Math.hypot(dx, dz) > 0.01) m.yawRad = Math.atan2(-dx, -dz);
        m.x = farTarget.x;
        m.z = farTarget.z;
        if (done) far.count = 0;
        groundSnap(c);
        return;
      }
    }
    const dx = player.x - m.x;
    const dz = player.z - m.z;
    const d = Math.hypot(dx, dz);
    if (d < 1) return;
    const step = Math.min(d, T.farSpeedMps * dtS);
    m.x += (dx / d) * step;
    m.z += (dz / d) * step;
    m.yawRad = Math.atan2(-dx, -dz);
    groundSnap(c);
  };

  return {
    spawn,
    despawn,
    repel(id, by) {
      const c = creatures.get(id);
      if (!c) return;
      events.emit('creature:repelled', { id, kind: c.sim.kind, by });
      c.brain.repel();
    },
    hint(x, y, z, alerted) {
      let told = 0;
      for (const c of creatures.values()) {
        const a = c.def.tuning.awareness;
        const state = c.sim.state;
        if (state === 'chase' || state === 'search' || state === 'catch' || state === 'retreat') {
          continue;
        }
        const mem = c.sim.memory;
        remember(mem, 'told', x, y, z, nowS);
        const want = alerted ? a.alerted - 0.05 : a.suspicious + 0.05;
        mem.awareness = Math.max(mem.awareness, want);
        mem.level = Math.max(mem.level, 1) as 0 | 1 | 2;
        mem.sinceStimulusS = 0;
        told++;
      }
      return told;
    },
    withdraw() {
      let went = 0;
      for (const c of snapshot()) if (c.brain.withdraw()) went++;
      return went;
    },
    stun(id, seconds, by) {
      const c = creatures.get(id);
      if (!c) return false;
      stunOne(c, seconds, by);
      return true;
    },
    stunNear(x, z, radiusM, seconds, by) {
      let n = 0;
      for (const c of creatures.values()) {
        const m = c.sim.mover;
        if (Math.hypot(m.x - x, m.z - z) > radiusM) continue;
        stunOne(c, seconds, by);
        n++;
      }
      return n;
    },
    brandishIron() {
      for (const c of creatures.values()) {
        const m = c.sim.mover;
        const reach = c.def.ironM;
        if (reach === null || c.sim.lod !== 'near' || c.sim.state === 'retreat') continue;
        if (Math.hypot(m.x - player.x, m.z - player.z) > reach) continue;
        events.emit('creature:repelled', { id: c.sim.id, kind: c.sim.kind, by: 'iron' });
        c.brain.repel();
        return true;
      }
      return false;
    },
    get: (id) => creatures.get(id)?.sim,
    list: () => sims,
    get nowS() {
      return nowS;
    },
    player,
    dispose() {
      for (const remove of removers) remove();
      creatures.clear();
      refreshList();
    },
  };
}

const NO_LAMPS: readonly { distanceM: number; rangeM: number; intensity01: number }[] = [];
