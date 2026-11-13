import type { ChudailTuning } from '@content/creatures/chudail';
import { AI_TUNING } from '@content/tuning/ai';
import type { Hfsm, StateDef, TransitionDef } from '@engine/ai/hfsm';
import { createHfsm } from '@engine/ai/hfsm';
import type { MoverTuning } from '@engine/ai/steering';
import { clearPath, yawToward } from '@engine/ai/steering';
import type { CreatureSim, CreatureWorld, HideSpotRef } from '../creature';
import { checkChance, recordFooled, recordFooledSpot } from '../habits';

/**
 * The Chudail's brain (GDD §8.1), an HFSM over `engine/ai/hfsm`:
 *
 * - **roam** { **wander** (legs about the night, leashed to the player), **lure** (a baby's crying
 *   ahead of the player; she waits in ambush off to one side) }
 * - **alert** { **investigate** (goes to the noise or the glimpse, lingers, looks about),
 *   **stalk** (follows behind, out of sight, after a glimpse) }
 * - **hunt** { **chase** (5.8 m/s upright, 7.2 m/s all-fours bursts of ≤ 4 s), **search** (the
 *   hide spots near where she lost you: the ones she saw you enter first, then the spots that
 *   fooled her before, then each other spot by her learned chance for its kind; then a sweep) }
 * - **catch** (the scream, then the player dies), **retreat** (dawn, or repelled by iron: she
 *   runs off and is gone).
 *
 * The brain decides; the runtime moves (`stepMover` every frame), perceives (10 Hz) and acts on the
 * world. Ticked at `CREATURES_TUNING.brainHz`.
 */
export type ChudailState =
  | 'roam'
  | 'wander'
  | 'lure'
  | 'alert'
  | 'investigate'
  | 'stalk'
  | 'hunt'
  | 'chase'
  | 'search'
  | 'catch'
  | 'retreat';

/** The brain's own scratch (allocated once per creature). */
export type ChudailMind = {
  /** Wander: the next leg starts at this time (after a pause). */
  nextLegAtS: number;
  wantLure: boolean;
  lastLureAtS: number;
  readonly lurePoint: { x: number; y: number; z: number };
  nextCryAtS: number;
  /** Investigate: when she reached the place (−1: not yet), and the stimulus she's following. */
  arrivedAtS: number;
  followingAtS: number;
  investigateDone: boolean;
  /** Stalk: next re-plan. */
  nextStalkPlanAtS: number;
  /** Chase: the all-fours burst and the rest after it, the next re-path, the last sighting. */
  burstUntilS: number;
  restUntilS: number;
  nextRepathAtS: number;
  lostSightAtS: number;
  /** Search: candidate spots, which one, its check, the sweep after. */
  readonly spots: HideSpotRef[];
  spotCount: number;
  spotIndex: number;
  checkUntilS: number;
  sweepUntilS: number;
  searchDone: boolean;
  /** Where the search centres (the last known place when it began). */
  readonly searchCentre: { x: number; y: number; z: number };
  /** Catch: the scream is over at this time. */
  catchDoneAtS: number;
  /** Retreat: why, and when it gives up getting away and just goes. */
  retreatReason: 'dawn' | 'repelled' | 'withdrawn';
  readonly scratch: { x: number; y: number; z: number };
  readonly candidates: HideSpotRef[];
};

export type ChudailCtx = {
  readonly sim: CreatureSim;
  readonly world: CreatureWorld;
  readonly t: ChudailTuning;
  readonly mind: ChudailMind;
  /** Search: the spot she opened held the player. */
  found: boolean;
  /** Leaf states entered so far (each is one transition, reported in order after the tick). */
  leafEnters: number;
  /** The machine (for `timeIn`). */
  hfsm(): Hfsm<ChudailState, ChudailCtx>;
  /** Sim time the active leaf was entered. */
  enteredAtS(): number;
};

export type ChudailBrain = {
  readonly hfsm: Hfsm<ChudailState, ChudailCtx>;
  readonly ctx: ChudailCtx;
  /** One brain tick (10 Hz). */
  tick(dtS: number): void;
  /** Iron or a bell drove her off (GDD §7.6). */
  repel(): void;
  /** The Director's Fade (P14.2): she slips away unless she's hunting; true if she went. */
  withdraw(): boolean;
};

/**
 * Her mover tuning with run and sprint scaled: gentle mode's "slower chases" (`gentleChaseScale`,
 * the default) or the Director's mercy (P14.2), or both multiplied.
 */
export function gentleMover(t: ChudailTuning, scale = t.gentleChaseScale): MoverTuning {
  const s = t.mover.speedsMps;
  return {
    ...t.mover,
    speedsMps: { ...s, run: s.run * scale, sprint: s.sprint * scale },
  };
}

/** Is the game hour inside her nightly window (which wraps past midnight)? */
export function isActiveHour(hour: number, a: ChudailTuning['activeHours']): boolean {
  return a.fromHour <= a.untilHour
    ? hour >= a.fromHour && hour < a.untilHour
    : hour >= a.fromHour || hour < a.untilHour;
}

const dist2 = (ax: number, az: number, bx: number, bz: number): number =>
  Math.hypot(bx - ax, bz - az);

const playerDist = (c: ChudailCtx): number =>
  dist2(c.sim.mover.x, c.sim.mover.z, c.world.player.x, c.world.player.z);

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Looks at the player's eye. */
function lookAtPlayer(c: ChudailCtx): void {
  const p = c.world.player;
  c.sim.lookAt.x = p.x;
  c.sim.lookAt.y = p.y + p.eyeM;
  c.sim.lookAt.z = p.z;
  c.sim.looking = true;
}

/** She learnt a hide spot just now (heard breathing in it, P14.7): it's searched at once. */
function heardInSpot(c: ChudailCtx): boolean {
  const now = c.world.nowS();
  for (const atS of c.sim.memory.seenEntering.values()) {
    if (now - atS <= c.t.search.heardSpotS) return true;
  }
  return false;
}

function canCatch(c: ChudailCtx): boolean {
  const p = c.world.player;
  // Not while a bell holds her (P14.2b).
  if (c.world.nowS() < c.sim.stunnedUntilS) return false;
  return p.alive && p.hidden === null && c.sim.seesPlayer && playerDist(c) <= c.t.chase.catchM;
}

// --- states ----------------------------------------------------------------------------------

function wanderLeg(c: ChudailCtx): void {
  const { sim, world, t, mind } = c;
  const p = world.player;
  const m = sim.mover;
  // Leashed: beyond the leash, the leg heads toward the player (the Director keeps her near).
  const leg = lerp(t.wander.legM.min, t.wander.legM.max, world.rand());
  let cx = m.x;
  let cz = m.z;
  if (dist2(m.x, m.z, p.x, p.z) > t.wander.leashM) {
    const d = dist2(m.x, m.z, p.x, p.z);
    cx = m.x + ((p.x - m.x) / d) * leg;
    cz = m.z + ((p.z - m.z) / d) * leg;
  }
  if (world.pointNear(cx, m.y, cz, leg, mind.scratch)) {
    world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
  }
  mind.nextLegAtS = Number.POSITIVE_INFINITY;
}

const wander: StateDef<ChudailState, ChudailCtx> = {
  id: 'wander',
  parent: 'roam',
  enter: (c) => {
    c.sim.mover.mode = 'walk';
    c.sim.gait = 'upright';
    c.sim.action = 'none';
    c.sim.looking = false;
    c.sim.wrongness = c.t.wrongness.calm;
    c.mind.wantLure = false;
    c.mind.nextLegAtS = c.world.nowS() + lerp(c.t.wander.pauseS.min, c.t.wander.pauseS.max, 0.3);
    clearPath(c.sim.mover);
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    const m = sim.mover;
    const idle = m.arrived || m.pathCount === 0;
    if (idle && mind.nextLegAtS === Number.POSITIVE_INFINITY) {
      // A leg ended: pause, and perhaps lure the player (GDD §8.1), more often on their habits.
      mind.nextLegAtS = now + lerp(t.wander.pauseS.min, t.wander.pauseS.max, world.rand());
      const p = world.player;
      const near = dist2(m.x, m.z, p.x, p.z) <= t.lure.playerWithinM;
      const cooled = now - mind.lastLureAtS >= t.lure.cooldownS;
      const ahead = p.x - Math.sin(p.yawRad) * t.lure.aheadM;
      const aheadZ = p.z - Math.cos(p.yawRad) * t.lure.aheadM;
      const habit = routeHabitAt(c, ahead, aheadZ);
      if (near && cooled && p.alive && world.rand() < t.lure.chance * (1 + habit)) {
        mind.wantLure = true;
      }
    } else if (idle && now >= mind.nextLegAtS) {
      wanderLeg(c);
    }
  },
};

function routeHabitAt(c: ChudailCtx, x: number, z: number): number {
  const h = c.world.habits;
  const key = `${Math.floor(x / AI_TUNING.routes.cellM)},${Math.floor(z / AI_TUNING.routes.cellM)}`;
  const n = h.routes.get(key) ?? 0;
  return n / (n + AI_TUNING.routes.habitPasses);
}

const lure: StateDef<ChudailState, ChudailCtx> = {
  id: 'lure',
  parent: 'roam',
  enter: (c) => {
    const { sim, world, t, mind } = c;
    const p = world.player;
    const now = world.nowS();
    mind.wantLure = false;
    mind.lastLureAtS = now;
    // The cry comes from ahead of the player; she waits off to one side of it.
    const fx = -Math.sin(p.yawRad);
    const fz = -Math.cos(p.yawRad);
    const lx = p.x + fx * t.lure.aheadM;
    const lz = p.z + fz * t.lure.aheadM;
    if (!world.pointNear(lx, p.y, lz, 4, mind.lurePoint)) {
      mind.lurePoint.x = lx;
      mind.lurePoint.y = p.y;
      mind.lurePoint.z = lz;
    }
    const side = world.rand() < 0.5 ? -1 : 1;
    const ax = mind.lurePoint.x - fz * side * t.lure.ambushOffsetM;
    const az = mind.lurePoint.z + fx * side * t.lure.ambushOffsetM;
    if (world.pointNear(ax, mind.lurePoint.y, az, 3, mind.scratch)) {
      world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
    }
    sim.mover.mode = dist2(sim.mover.x, sim.mover.z, ax, az) > 20 ? 'run' : 'walk';
    sim.wrongness = t.wrongness.stalking;
    mind.nextCryAtS = now + 1;
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    if (now >= mind.nextCryAtS) {
      world.cry(sim, mind.lurePoint.x, mind.lurePoint.y, mind.lurePoint.z);
      mind.nextCryAtS = now + t.lure.cryEveryS;
    }
    if (sim.mover.arrived) {
      sim.mover.mode = 'still';
      sim.mover.yawRad = yawToward(world.player.x - sim.mover.x, world.player.z - sim.mover.z);
      lookAtPlayer(c);
    }
  },
};

function followLastKnown(c: ChudailCtx): void {
  const { sim, world, mind } = c;
  const lk = sim.memory.lastKnown;
  if (!lk) return;
  mind.followingAtS = lk.atS;
  mind.arrivedAtS = -1;
  if (!world.pathTo(sim, lk.x, lk.y, lk.z) && world.pointNear(lk.x, lk.y, lk.z, 4, mind.scratch)) {
    world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
  }
}

const investigate: StateDef<ChudailState, ChudailCtx> = {
  id: 'investigate',
  parent: 'alert',
  enter: (c) => {
    c.mind.investigateDone = false;
    c.sim.mover.mode = 'walk';
    c.sim.gait = 'upright';
    c.sim.action = 'none';
    c.sim.looking = false;
    c.sim.wrongness = c.t.wrongness.stalking;
    followLastKnown(c);
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    const lk = sim.memory.lastKnown;
    if (lk && lk.atS > mind.followingAtS) followLastKnown(c); // fresher news
    if (sim.memory.awareness > (t.awareness.suspicious + t.awareness.alerted) / 2) {
      sim.mover.mode = 'run';
    }
    if (sim.mover.arrived || sim.mover.pathCount === 0) {
      if (mind.arrivedAtS < 0) mind.arrivedAtS = now;
      sim.mover.mode = 'still';
      // Looks about: turns a quarter every couple of seconds.
      sim.mover.yawRad += (Math.PI / 2) * (1 / 20);
      if (now - mind.arrivedAtS >= t.investigate.lingerS) mind.investigateDone = true;
    }
    if (c.sim.state === 'investigate' && now - mind.followingAtS > t.investigate.maxS) {
      mind.investigateDone = true;
    }
  },
};

const stalk: StateDef<ChudailState, ChudailCtx> = {
  id: 'stalk',
  parent: 'alert',
  enter: (c) => {
    c.sim.mover.mode = 'walk';
    c.sim.wrongness = c.t.wrongness.stalking;
    c.mind.nextStalkPlanAtS = 0;
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    const p = world.player;
    if (sim.seesPlayer) lookAtPlayer(c);
    else sim.looking = false;
    if (now < mind.nextStalkPlanAtS) return;
    mind.nextStalkPlanAtS = now + 1;
    // Behind them, at the stalking distance, out of their view.
    const keep = lerp(t.stalk.keepM.min, t.stalk.keepM.max, world.rand());
    const bx = p.x + Math.sin(p.yawRad) * keep;
    const bz = p.z + Math.cos(p.yawRad) * keep;
    if (world.pointNear(bx, p.y, bz, 4, mind.scratch)) {
      world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
    }
    sim.mover.mode = playerDist(c) > t.stalk.keepM.max + 6 ? 'run' : 'creep';
  },
};

const chase: StateDef<ChudailState, ChudailCtx> = {
  id: 'chase',
  parent: 'hunt',
  enter: (c) => {
    const now = c.world.nowS();
    c.sim.mover.mode = 'run';
    c.sim.gait = 'upright';
    c.sim.action = 'none';
    c.sim.wrongness = c.t.wrongness.hunting;
    c.mind.burstUntilS = 0;
    c.mind.restUntilS = now + 1;
    c.mind.nextRepathAtS = 0;
    c.mind.lostSightAtS = now;
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    const p = world.player;
    if (sim.seesPlayer) {
      mind.lostSightAtS = now;
      lookAtPlayer(c);
    }
    // All-fours bursts (GDD: 7.2 m/s, 4 s at most), then a rest upright.
    if (now < mind.burstUntilS) {
      sim.mover.mode = 'sprint';
      sim.gait = 'crawl';
    } else {
      sim.mover.mode = 'run';
      sim.gait = 'upright';
      if (mind.burstUntilS > 0 && mind.restUntilS < mind.burstUntilS) {
        mind.restUntilS = now + t.chase.burstRestS;
      }
      if (now >= mind.restUntilS && playerDist(c) > 4 && sim.seesPlayer) {
        mind.burstUntilS = now + t.chase.burstS;
      }
    }
    if (now >= mind.nextRepathAtS) {
      mind.nextRepathAtS = now + 1 / t.chase.repathHz;
      const lk = sim.memory.lastKnown;
      if (sim.seesPlayer) world.pathTo(sim, p.x, p.y, p.z);
      else if (lk) world.pathTo(sim, lk.x, lk.y, lk.z);
    }
  },
};

function beginSearch(c: ChudailCtx): void {
  const { sim, world, t, mind } = c;
  const lk = sim.memory.lastKnown;
  const cx = lk ? lk.x : sim.mover.x;
  const cy = lk ? lk.y : sim.mover.y;
  const cz = lk ? lk.z : sim.mover.z;
  mind.searchCentre.x = cx;
  mind.searchCentre.y = cy;
  mind.searchCentre.z = cz;
  const n = world.hideSpotsNear(cx, cz, t.search.radiusM, mind.candidates);
  // Order: spots she saw the player enter (sure), spots that fooled her before (she remembers
  // them), then the rest by her learned chance for their kind (GDD §8.1), nearest first.
  mind.spotCount = 0;
  const take = (s: HideSpotRef): void => {
    if (mind.spotCount >= t.search.maxSpots) return;
    for (let i = 0; i < mind.spotCount; i++) if (mind.spots[i] === s) return;
    mind.spots[mind.spotCount++] = s;
  };
  for (let i = 0; i < n; i++) {
    const s = mind.candidates[i] as HideSpotRef;
    if (sim.memory.seenEntering.has(s.id)) take(s);
  }
  for (let i = 0; i < n; i++) {
    const s = mind.candidates[i] as HideSpotRef;
    if (world.habits.fooledSpots.has(s.id)) take(s);
  }
  for (let i = 0; i < n; i++) {
    const s = mind.candidates[i] as HideSpotRef;
    if (world.rand() < checkChance(world.habits, s.kind, AI_TUNING.learning)) take(s);
  }
  mind.spotIndex = 0;
  mind.checkUntilS = -1;
  mind.sweepUntilS = -1;
  mind.searchDone = false;
  goToSpot(c);
}

function goToSpot(c: ChudailCtx): void {
  const { sim, world, mind } = c;
  const s = mind.spots[mind.spotIndex];
  if (mind.spotIndex >= mind.spotCount || !s) return;
  sim.mover.mode = 'walk';
  world.pathTo(sim, s.frontX, s.y, s.frontZ);
}

const search: StateDef<ChudailState, ChudailCtx> = {
  id: 'search',
  parent: 'hunt',
  enter: (c) => {
    c.sim.gait = 'upright';
    c.sim.wrongness = c.t.wrongness.hunting;
    c.sim.looking = false;
    beginSearch(c);
  },
  exit: (c, to) => {
    c.sim.action = 'none';
    if (to === 'catch' || to === 'chase') return;
    // She gave up: if the player was hidden near, that spot fooled her (GDD §8.1, she learns).
    const h = c.world.player.hidden;
    const centre = c.mind.searchCentre;
    if (h && dist2(h.x, h.z, centre.x, centre.z) <= c.t.search.radiusM) {
      recordFooled(c.world.habits, h.kind);
      recordFooledSpot(c.world.habits, h.id);
    }
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    if (now - c.enteredAtS() >= t.search.maxS) {
      mind.searchDone = true;
      return;
    }
    if (mind.spotIndex < mind.spotCount) {
      const s = mind.spots[mind.spotIndex] as HideSpotRef;
      if (mind.checkUntilS < 0) {
        if (sim.mover.arrived || sim.mover.pathCount === 0) {
          // Couldn't get to it (a locked door, off the mesh): the next one.
          if (dist2(sim.mover.x, sim.mover.z, s.frontX, s.frontZ) > t.search.reachM) {
            mind.spotIndex++;
            goToSpot(c);
            return;
          }
          // At the spot: opens it.
          mind.checkUntilS = now + t.search.checkS;
          sim.mover.mode = 'still';
          sim.mover.yawRad = yawToward(s.x - sim.mover.x, s.z - sim.mover.z);
          sim.action = 'search';
        }
      } else if (now >= mind.checkUntilS) {
        const found = world.player.hidden?.id === s.id;
        world.searched(sim, s, found);
        sim.action = 'none';
        if (found) {
          c.found = true;
          return;
        }
        mind.spotIndex++;
        mind.checkUntilS = -1;
        goToSpot(c);
      }
      return;
    }
    // No spot left: sweeps about the last known place, then gives up.
    if (mind.sweepUntilS < 0) mind.sweepUntilS = now + t.search.sweepS;
    if (now >= mind.sweepUntilS) {
      mind.searchDone = true;
      return;
    }
    if (sim.mover.arrived || sim.mover.pathCount === 0) {
      const ctr = mind.searchCentre;
      if (world.pointNear(ctr.x, ctr.y, ctr.z, t.search.radiusM * 0.6, mind.scratch)) {
        sim.mover.mode = 'walk';
        world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
      }
    }
  },
};

const catchState: StateDef<ChudailState, ChudailCtx> = {
  id: 'catch',
  enter: (c) => {
    c.sim.mover.mode = 'still';
    clearPath(c.sim.mover);
    c.sim.action = 'scream';
    c.sim.gait = 'upright';
    lookAtPlayer(c);
    c.mind.catchDoneAtS = c.world.nowS() + c.t.catch.screamS;
    c.world.catchPlayer(c.sim);
  },
};

const retreat: StateDef<ChudailState, ChudailCtx> = {
  id: 'retreat',
  enter: (c) => {
    const { sim, world, t, mind } = c;
    const p = world.player;
    const m = sim.mover;
    sim.action = 'none';
    sim.looking = false;
    sim.gait = 'upright';
    const d = Math.max(0.01, dist2(p.x, p.z, m.x, m.z));
    const fx = m.x + ((m.x - p.x) / d) * t.retreat.fleeM;
    const fz = m.z + ((m.z - p.z) / d) * t.retreat.fleeM;
    m.mode = 'run';
    if (world.pointNear(fx, m.y, fz, 10, mind.scratch)) {
      world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
    }
  },
  update: (c) => {
    const { sim, world, mind } = c;
    const m = sim.mover;
    if (m.arrived || m.pathCount === 0 || c.enteredAtS() + 15 <= world.nowS()) {
      world.despawn(sim, mind.retreatReason);
    }
  },
};

const STATES: StateDef<ChudailState, ChudailCtx>[] = [
  { id: 'roam', initial: 'wander' },
  wander,
  lure,
  { id: 'alert', initial: 'investigate' },
  investigate,
  stalk,
  { id: 'hunt', initial: 'chase' },
  chase,
  search,
  catchState,
  retreat,
];

const TRANSITIONS: TransitionDef<ChudailState, ChudailCtx>[] = [
  {
    from: '*',
    to: 'retreat',
    when: (c) => !isActiveHour(c.world.hour(), c.t.activeHours) && c.sim.state !== 'catch',
    reason: 'dawn',
  },
  { from: 'hunt', to: 'catch', when: canCatch, reason: 'caught you' },
  { from: 'search', to: 'catch', when: (c) => c.found, reason: 'found you hiding' },
  {
    from: 'roam',
    to: 'chase',
    when: (c) => c.sim.memory.level === 2 && c.sim.seesPlayer && c.world.player.alive,
    reason: 'saw you',
  },
  {
    from: 'roam',
    to: 'investigate',
    when: (c) => c.sim.memory.level >= 1 && c.sim.memory.lastKnown !== null,
    reason: 'heard or glimpsed you',
  },
  {
    from: 'alert',
    to: 'chase',
    when: (c) => c.sim.memory.level === 2 && c.sim.seesPlayer && c.world.player.alive,
    reason: 'saw you',
  },
  // Breathing heard from a hiding place (P14.7): like seeing them get in, she searches it.
  { from: 'roam', to: 'search', when: heardInSpot, reason: 'heard you breathing' },
  { from: 'alert', to: 'search', when: heardInSpot, reason: 'heard you breathing' },
  {
    from: 'investigate',
    to: 'stalk',
    when: (c) =>
      c.sim.memory.level === 1 &&
      c.sim.memory.lastKnown?.kind === 'seen' &&
      !c.sim.seesPlayer &&
      c.world.player.hidden === null,
    reason: 'glimpsed you',
  },
  {
    from: 'investigate',
    to: 'wander',
    when: (c) => c.mind.investigateDone && c.sim.memory.level === 0,
    reason: 'nothing there',
  },
  {
    from: 'investigate',
    to: 'search',
    when: (c) => c.mind.investigateDone && c.sim.memory.level >= 1,
    reason: 'you must be near',
  },
  {
    from: 'stalk',
    to: 'chase',
    when: (c) =>
      c.world.player.alive &&
      c.world.player.hidden === null &&
      (playerDist(c) < c.t.stalk.chaseWithinM || c.hfsm().timeIn('stalk') > c.t.stalk.maxS),
    reason: 'close enough',
  },
  {
    from: 'stalk',
    to: 'wander',
    when: (c) => c.sim.memory.level === 0,
    reason: 'lost interest',
  },
  {
    from: 'chase',
    to: 'search',
    when: (c) =>
      c.world.player.hidden !== null ||
      c.world.nowS() - c.mind.lostSightAtS > c.t.chase.loseSightS ||
      !c.world.player.alive,
    reason: 'lost you',
  },
  {
    from: 'search',
    to: 'chase',
    when: (c) => c.sim.seesPlayer && c.sim.memory.level === 2 && c.world.player.hidden === null,
    reason: 'saw you again',
  },
  { from: 'search', to: 'wander', when: (c) => c.mind.searchDone, reason: 'gave up' },
  {
    from: 'lure',
    to: 'wander',
    when: (c) => c.hfsm().timeIn('lure') > c.t.lure.waitS,
    reason: 'no one came',
  },
  { from: 'wander', to: 'lure', when: (c) => c.mind.wantLure, reason: 'lure' },
];

export function createChudailMind(maxSpots: number): ChudailMind {
  return {
    nextLegAtS: 0,
    wantLure: false,
    lastLureAtS: Number.NEGATIVE_INFINITY,
    lurePoint: { x: 0, y: 0, z: 0 },
    nextCryAtS: 0,
    arrivedAtS: -1,
    followingAtS: 0,
    investigateDone: false,
    nextStalkPlanAtS: 0,
    burstUntilS: 0,
    restUntilS: 0,
    nextRepathAtS: 0,
    lostSightAtS: 0,
    spots: new Array<HideSpotRef>(maxSpots),
    spotCount: 0,
    spotIndex: 0,
    checkUntilS: -1,
    sweepUntilS: -1,
    searchDone: false,
    searchCentre: { x: 0, y: 0, z: 0 },
    catchDoneAtS: 0,
    retreatReason: 'dawn',
    scratch: { x: 0, y: 0, z: 0 },
    candidates: [],
  };
}

/**
 * A Chudail's brain over her sim and the world. `onState` hears every leaf change in order, even
 * several in one tick (the runtime emits `creature:state-changed`); the sim's `state` and `label`
 * follow the machine.
 */
export function createChudailBrain(
  sim: CreatureSim,
  world: CreatureWorld,
  t: ChudailTuning,
  onState?: (from: ChudailState, to: ChudailState, reason: string) => void,
): ChudailBrain {
  const mind = createChudailMind(t.search.maxSpots);
  let machine: Hfsm<ChudailState, ChudailCtx> | null = null;
  const ctx: ChudailCtx = {
    sim,
    world,
    t,
    mind,
    found: false,
    leafEnters: 0,
    hfsm: () => machine as Hfsm<ChudailState, ChudailCtx>,
    enteredAtS: () => world.nowS() - (machine as Hfsm<ChudailState, ChudailCtx>).timeIn(),
  };
  // Leaves count their entries (not the first, from nothing: that isn't a transition).
  const states = STATES.map(
    (s): StateDef<ChudailState, ChudailCtx> =>
      s.initial !== undefined
        ? s
        : {
            ...s,
            enter: (c, from) => {
              if (from !== null) c.leafEnters++;
              s.enter?.(c, from);
            },
          },
  );
  const hfsm = createHfsm<ChudailState, ChudailCtx>({
    states,
    transitions: TRANSITIONS,
    initial: 'wander',
  });
  machine = hfsm;
  let reported = 0;
  const sync = (): void => {
    sim.state = hfsm.state;
    sim.label = hfsm.label();
    const fresh = ctx.leafEnters - reported;
    if (fresh <= 0) return;
    reported = ctx.leafEnters;
    if (hfsm.state !== 'search') ctx.found = false;
    if (!onState) return;
    const h = hfsm.history();
    for (let i = Math.max(0, h.length - fresh); i < h.length; i++) {
      const e = h[i];
      if (e) onState(e.from, e.to, e.reason);
    }
  };
  sim.state = hfsm.state;
  sim.label = hfsm.label();
  return {
    hfsm,
    ctx,
    tick(dtS) {
      hfsm.tick(ctx, dtS);
      sync();
    },
    repel() {
      mind.retreatReason = 'repelled';
      hfsm.go('retreat', ctx, 'repelled');
      sync();
    },
    withdraw() {
      const s = hfsm.state;
      if (s === 'chase' || s === 'search' || s === 'catch' || s === 'retreat') return false;
      mind.retreatReason = 'withdrawn';
      hfsm.go('retreat', ctx, 'withdrawn');
      sync();
      return true;
    },
  };
}
