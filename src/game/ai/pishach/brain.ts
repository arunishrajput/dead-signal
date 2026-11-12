import type { PishachTuning } from '@content/creatures/pishach';
import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import type { Hfsm, StateDef, TransitionDef } from '@engine/ai/hfsm';
import { createHfsm } from '@engine/ai/hfsm';
import type { ScentPoint } from '@engine/ai/scent';
import type { SpeedMode } from '@engine/ai/steering';
import { clearPath, yawToward } from '@engine/ai/steering';
import type { CreatureBrain, CreatureSim, CreatureWorld } from '../creature';
import { inBeam } from './light';
import type { PackMember, PackRegistry } from './pack';
import { prowlAim } from './pack';
import { bearing } from './ring';

/**
 * A Pishach's brain (GDD §8.2, P14.4), an HFSM over `engine/ai/hfsm`, one per member of a pack
 * (`pack.ts` coordinates them):
 *
 * - **prowl**: no contact; the leader goes to what a member heard, else runs the player's scent
 *   trail, else roams (leashed toward the player); the others trail it in formation.
 * - **hunt** { **encircle** (takes its ring slot; the alpha holds the front and screeches to draw
 *   the light), **strike** (granted by the pack, one at a time from outside the player's view:
 *   closes on all fours and strikes within `hitM`: the first blow wounds, a second kills),
 *   **regroup** (hit-and-run: back out to the ring) }
 * - **freeze**: held (the focus beam on it: rigid and trembling; or a bell).
 * - **flee**: inside a diya's circle (fire): out of it, then back to the hunt.
 * - **retreat**: dawn, repelled or withdrawn: runs off and is gone.
 *
 * Every tick, before the machine: the pack's coordinator (scent, knowledge, ring, strike, the
 * beam's victim); the beam's freeze (`world.stun(sim, beamFreezeS, 'beam')`); light slows it
 * (`speedScale`). Ticked at `CREATURES_TUNING.brainHz`.
 */
export type PishachState =
  | 'prowl'
  | 'hunt'
  | 'encircle'
  | 'strike'
  | 'regroup'
  | 'freeze'
  | 'flee'
  | 'retreat';

/** The brain's own scratch (allocated once per creature). */
export type PishachMind = {
  readonly aim: { x: number; y: number; z: number; trailAgeS: number };
  readonly scent: ScentPoint;
  readonly scratch: { x: number; y: number; z: number };
  /** The end of the path it's on (to re-path only when the target moved). */
  readonly pathEnd: { x: number; z: number };
  hasPathEnd: boolean;
  nextPlanAtS: number;
  /** Roaming: the next leg starts at this time (after a pause). */
  nextLegAtS: number;
  /** The alpha's screech: next one, and the one sounding until. */
  nextScreechAtS: number;
  screechUntilS: number;
  /** Strike: gives up at, done, what the blow did. */
  strikeUntilS: number;
  strikeDone: boolean;
  lastHit: 'wounded' | 'killed' | 'none' | null;
  nextRepathAtS: number;
  regroupDone: boolean;
  /** Flee: the way out of the fire, and when it's done. */
  fleeDone: boolean;
  fleeUntilS: number;
  /** The freeze is the beam's (it trembles), not a bell's. */
  frozenByBeam: boolean;
  /** Lit this tick (slowed). */
  lit: boolean;
  retreatReason: 'dawn' | 'repelled' | 'withdrawn';
  gone: boolean;
};

export type PishachCtx = {
  readonly sim: CreatureSim;
  readonly world: CreatureWorld;
  readonly t: PishachTuning;
  readonly mind: PishachMind;
  readonly member: PackMember;
  readonly reg: PackRegistry;
  leafEnters: number;
  hfsm(): Hfsm<PishachState, PishachCtx>;
  enteredAtS(): number;
};

export type PishachBrain = CreatureBrain & {
  readonly hfsm: Hfsm<PishachState, PishachCtx>;
  readonly ctx: PishachCtx;
};

/** Is the game hour inside their nightly window (which wraps past midnight)? */
export function isActiveHour(hour: number, a: PishachTuning['activeHours']): boolean {
  return a.fromHour <= a.untilHour
    ? hour >= a.fromHour && hour < a.untilHour
    : hour >= a.fromHour || hour < a.untilHour;
}

/**
 * Is it lit (GDD §8.2: ordinary light slows them by 20 %)? In the torch's beam (or its focus), or
 * it sees a player lit up (the torch, a lamp) at `lampLit01` or more.
 */
export function isLit(sim: CreatureSim, world: CreatureWorld, t: PishachTuning): boolean {
  const p = world.player;
  const m = sim.mover;
  const F = FLASHLIGHT_TUNING;
  const r = t.beam.bodyRadiusM;
  if (p.torchLit && inBeam(p.x, p.z, p.yawRad, m.x, m.z, F.coneDeg, F.rangeM, r)) return true;
  if (p.torchFocused && inBeam(p.x, p.z, p.yawRad, m.x, m.z, F.focus.coneDeg, F.focus.rangeM, r)) {
    return true;
  }
  return sim.seesPlayer && p.light01 >= t.lampLit01;
}

const dist = (ax: number, az: number, bx: number, bz: number): number =>
  Math.hypot(bx - ax, bz - az);

const playerDist = (c: PishachCtx): number =>
  dist(c.sim.mover.x, c.sim.mover.z, c.world.player.x, c.world.player.z);

const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;

const idle = (c: PishachCtx): boolean => c.sim.mover.arrived || c.sim.mover.pathCount === 0;

/** On all fours at a run (the arms as front legs), else the crouched lope. */
function setMode(c: PishachCtx, mode: SpeedMode): void {
  c.sim.mover.mode = mode;
  c.sim.gait = mode === 'run' || mode === 'sprint' ? 'crawl' : 'upright';
}

function lookAtPlayer(c: PishachCtx): void {
  const p = c.world.player;
  c.sim.lookAt.x = p.x;
  c.sim.lookAt.y = p.y + p.eyeM;
  c.sim.lookAt.z = p.z;
  c.sim.looking = true;
}

/** Paths to (x, z) unless already headed within `repathM` of it (or `force`). */
function goTo(c: PishachCtx, x: number, y: number, z: number, force: boolean): void {
  const { sim, world, mind, t } = c;
  if (
    !force &&
    mind.hasPathEnd &&
    !idle(c) &&
    dist(mind.pathEnd.x, mind.pathEnd.z, x, z) <= t.ring.repathM
  ) {
    return;
  }
  mind.pathEnd.x = x;
  mind.pathEnd.z = z;
  mind.hasPathEnd = true;
  if (!world.pathTo(sim, x, y, z) && world.pointNear(x, y, z, 3, mind.scratch)) {
    world.pathTo(sim, mind.scratch.x, mind.scratch.y, mind.scratch.z);
  }
}

function stop(c: PishachCtx): void {
  c.sim.mover.mode = 'still';
  c.sim.gait = 'upright';
  if (c.sim.mover.pathCount > 0) clearPath(c.sim.mover);
  c.mind.hasPathEnd = false;
}

// --- states ----------------------------------------------------------------------------------

function roamLeg(c: PishachCtx): void {
  const { sim, world, t, mind } = c;
  const p = world.player;
  const m = sim.mover;
  // Leashed: beyond the leash, legs head toward the player (the Director brought them for you).
  const leg = lerp(t.roam.legM.min, t.roam.legM.max, world.rand());
  let cx = m.x;
  let cz = m.z;
  const d = dist(m.x, m.z, p.x, p.z);
  if (d > t.roam.leashM) {
    cx = m.x + ((p.x - m.x) / d) * leg;
    cz = m.z + ((p.z - m.z) / d) * leg;
  }
  if (world.pointNear(cx, m.y, cz, leg, mind.scratch)) {
    goTo(c, mind.scratch.x, mind.scratch.y, mind.scratch.z, true);
  }
  setMode(c, 'walk');
  mind.nextLegAtS = Number.POSITIVE_INFINITY;
}

const prowl: StateDef<PishachState, PishachCtx> = {
  id: 'prowl',
  enter: (c) => {
    c.member.status = 'prowl';
    c.sim.action = 'none';
    c.sim.looking = false;
    c.sim.wrongness = c.t.wrongness.calm;
    c.mind.nextPlanAtS = 0;
    c.mind.nextLegAtS = c.world.nowS() + c.t.roam.pauseS.min;
    stop(c);
  },
  update: (c) => {
    const { world, t, mind, sim } = c;
    const now = world.nowS();
    if (now < mind.nextPlanAtS && !idle(c)) return;
    mind.nextPlanAtS = now + t.follow.replanS;
    const aim = prowlAim(c.reg, c.member, world, t, mind.aim, mind.scent);
    if (aim === 'roam') {
      if (!idle(c)) return;
      if (mind.nextLegAtS === Number.POSITIVE_INFINITY) {
        // A leg ended: pause, listening.
        stop(c);
        mind.nextLegAtS = now + lerp(t.roam.pauseS.min, t.roam.pauseS.max, world.rand());
      } else if (now >= mind.nextLegAtS) {
        roamLeg(c);
      }
      return;
    }
    mind.nextLegAtS = now;
    const a = mind.aim;
    const d = dist(sim.mover.x, sim.mover.z, a.x, a.z);
    if (aim === 'follow' && d <= t.ring.arriveM) {
      stop(c);
      return;
    }
    goTo(c, a.x, a.y, a.z, false);
    if (aim === 'scent') setMode(c, a.trailAgeS < t.scent.hotS ? 'run' : 'walk');
    else if (aim === 'follow') setMode(c, d > t.follow.runBeyondM ? 'run' : 'walk');
    else setMode(c, 'walk');
  },
};

const hunt: StateDef<PishachState, PishachCtx> = {
  id: 'hunt',
  initial: 'encircle',
  enter: (c) => {
    c.sim.wrongness = c.t.wrongness.hunting;
  },
  update: (c) => {
    lookAtPlayer(c);
  },
};

const encircle: StateDef<PishachState, PishachCtx> = {
  id: 'encircle',
  parent: 'hunt',
  enter: (c) => {
    const now = c.world.nowS();
    c.member.status = 'ring';
    c.sim.action = 'none';
    c.mind.nextPlanAtS = 0;
    c.mind.hasPathEnd = false;
    const e = c.t.screech.everyS;
    c.mind.nextScreechAtS = Math.max(c.mind.nextScreechAtS, now + lerp(0, e.min, c.world.rand()));
  },
  update: (c) => {
    const { sim, world, t, mind, member } = c;
    const now = world.nowS();
    const p = world.player;
    const m = sim.mover;
    let tx = member.slotAt.x;
    let tz = member.slotAt.z;
    if (member.slot < 0) {
      // No slot (a spare): it keeps the ring's distance on its own side.
      const b = bearing(p.x, p.z, m.x, m.z);
      tx = p.x - Math.sin(b) * member.pack.radiusM;
      tz = p.z - Math.cos(b) * member.pack.radiusM;
    }
    const d = dist(m.x, m.z, tx, tz);
    if (d > t.ring.arriveM) {
      goTo(c, tx, p.y, tz, now >= mind.nextPlanAtS);
      if (now >= mind.nextPlanAtS) mind.nextPlanAtS = now + t.ring.repathS;
      setMode(c, d > t.ring.runBeyondM ? 'run' : 'walk');
    } else {
      // At its slot: holds, facing the player.
      stop(c);
      m.yawRad = yawToward(p.x - m.x, p.z - m.z);
    }
    // The alpha holds the front and screeches to draw the light (GDD §8.2).
    if (member.pack.alpha === member) {
      if (d <= t.ring.arriveM + 0.5 && now >= mind.nextScreechAtS) {
        mind.screechUntilS = now + t.screech.holdS;
        const e = t.screech.everyS;
        mind.nextScreechAtS = mind.screechUntilS + lerp(e.min, e.max, world.rand());
      }
      sim.action = now < mind.screechUntilS ? 'scream' : 'none';
    }
  },
  exit: (c) => {
    c.sim.action = 'none';
  },
};

const strike: StateDef<PishachState, PishachCtx> = {
  id: 'strike',
  parent: 'hunt',
  enter: (c) => {
    const now = c.world.nowS();
    c.member.status = 'strike';
    c.sim.action = 'none';
    setMode(c, 'sprint');
    c.mind.strikeUntilS = now + c.t.strike.maxS;
    c.mind.strikeDone = false;
    c.mind.lastHit = null;
    c.mind.nextRepathAtS = 0;
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    const now = world.nowS();
    const p = world.player;
    if (now >= mind.nextRepathAtS) {
      mind.nextRepathAtS = now + 1 / t.strike.repathHz;
      goTo(c, p.x, p.y, p.z, true);
    }
    setMode(c, 'sprint');
    const d = playerDist(c);
    sim.action = d <= t.strike.lungeM ? 'reach' : 'none';
    if (!mind.strikeDone && d <= t.hitM) {
      // GDD §7.7: the first blow wounds, a second while wounded kills.
      mind.lastHit = world.hitPlayer(sim);
      mind.strikeDone = true;
    }
    if (now >= mind.strikeUntilS) mind.strikeDone = true;
  },
  exit: (c) => {
    c.sim.action = 'none';
    c.reg.endStrike(c.member, c.world.nowS(), c.world.rand);
  },
};

const regroup: StateDef<PishachState, PishachCtx> = {
  id: 'regroup',
  parent: 'hunt',
  enter: (c) => {
    const { sim, world, member } = c;
    const p = world.player;
    const m = sim.mover;
    member.status = 'regroup';
    c.mind.regroupDone = false;
    // Hit-and-run: straight back out to the (loosened) ring on its own side.
    const b = bearing(p.x, p.z, m.x, m.z);
    const r = member.pack.radiusM + 1;
    goTo(c, p.x - Math.sin(b) * r, p.y, p.z - Math.cos(b) * r, true);
    setMode(c, 'run');
  },
  update: (c) => {
    const { world, t, mind, member } = c;
    if (
      playerDist(c) >= member.pack.radiusM - 0.5 ||
      idle(c) ||
      world.nowS() - c.enteredAtS() >= t.regroup.maxS
    ) {
      mind.regroupDone = true;
    }
  },
};

const freeze: StateDef<PishachState, PishachCtx> = {
  id: 'freeze',
  enter: (c) => {
    c.member.status = 'frozen';
    c.sim.action = 'none';
    stop(c);
    c.sim.wrongness = c.mind.frozenByBeam ? c.t.wrongness.frozen : c.t.wrongness.hunting;
    lookAtPlayer(c);
    if (c.member.pack.striker === c.member) {
      c.reg.endStrike(c.member, c.world.nowS(), c.world.rand);
    }
  },
  update: (c) => {
    c.sim.mover.mode = 'still';
  },
  exit: (c) => {
    c.mind.frozenByBeam = false;
    c.sim.wrongness = c.t.wrongness.hunting;
  },
};

/** A way out of the fire: `distM` off, away from the player first, then round both ways. */
function fleePoint(c: PishachCtx): void {
  const { sim, world, t } = c;
  const m = sim.mover;
  const p = world.player;
  const away =
    (dist(m.x, m.z, p.x, p.z) > 0.1 ? bearing(p.x, p.z, m.x, m.z) : m.yawRad + Math.PI) +
    (world.rand() - 0.5) * 0.8;
  const n = Math.max(1, t.flee.directions);
  const step = (Math.PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const k = ((i + 1) >> 1) * (i % 2 === 1 ? 1 : -1);
    const b = away + k * step;
    const x = m.x - Math.sin(b) * t.flee.distM;
    const z = m.z - Math.cos(b) * t.flee.distM;
    if (!world.warded(sim, x, z)) {
      goTo(c, x, m.y, z, true);
      return;
    }
  }
  goTo(
    c,
    m.x - Math.sin(away) * t.flee.distM * 2,
    m.y,
    m.z - Math.cos(away) * t.flee.distM * 2,
    true,
  );
}

const flee: StateDef<PishachState, PishachCtx> = {
  id: 'flee',
  enter: (c) => {
    c.member.status = 'flee';
    c.sim.action = 'none';
    c.sim.looking = false;
    c.mind.fleeDone = false;
    c.mind.fleeUntilS = c.world.nowS() + c.t.flee.maxS;
    if (c.member.pack.striker === c.member) {
      c.reg.endStrike(c.member, c.world.nowS(), c.world.rand);
    }
    fleePoint(c);
    setMode(c, 'sprint');
  },
  update: (c) => {
    const { sim, world, mind } = c;
    const m = sim.mover;
    const out = !world.warded(sim, m.x, m.z);
    if (out && (idle(c) || world.nowS() >= mind.fleeUntilS)) {
      mind.fleeDone = true;
      return;
    }
    if (!out && idle(c)) fleePoint(c); // still in the circle: further
    setMode(c, 'sprint');
  },
};

const retreat: StateDef<PishachState, PishachCtx> = {
  id: 'retreat',
  enter: (c) => {
    const { sim, world, t, member } = c;
    const p = world.player;
    const m = sim.mover;
    member.status = 'retreat';
    sim.action = 'none';
    sim.looking = false;
    const d = Math.max(0.01, dist(p.x, p.z, m.x, m.z));
    goTo(
      c,
      m.x + ((m.x - p.x) / d) * t.retreat.fleeM,
      m.y,
      m.z + ((m.z - p.z) / d) * t.retreat.fleeM,
      true,
    );
    setMode(c, 'run');
  },
  update: (c) => {
    const { sim, world, t, mind } = c;
    if (idle(c) || world.nowS() - c.enteredAtS() >= t.retreat.maxS) {
      mind.gone = true;
      c.reg.leave(sim.id);
      world.despawn(sim, mind.retreatReason);
    }
  },
};

const STATES: StateDef<PishachState, PishachCtx>[] = [
  prowl,
  hunt,
  encircle,
  strike,
  regroup,
  freeze,
  flee,
  retreat,
];

const stunned = (c: PishachCtx): boolean => c.world.nowS() < c.sim.stunnedUntilS;
const inFire = (c: PishachCtx): boolean => c.world.warded(c.sim, c.sim.mover.x, c.sim.mover.z);
const hunting = (c: PishachCtx): boolean => c.member.pack.hunting;

const TRANSITIONS: TransitionDef<PishachState, PishachCtx>[] = [
  {
    from: '*',
    to: 'retreat',
    when: (c) => !isActiveHour(c.world.hour(), c.t.activeHours),
    reason: 'dawn',
  },
  {
    from: '*',
    to: 'freeze',
    when: (c) => c.sim.state !== 'retreat' && stunned(c),
    reason: 'held',
  },
  {
    from: '*',
    to: 'flee',
    when: (c) => c.sim.state !== 'retreat' && c.sim.state !== 'freeze' && inFire(c),
    reason: 'fire',
  },
  { from: 'freeze', to: 'flee', when: (c) => !stunned(c) && inFire(c), reason: 'fire' },
  { from: 'freeze', to: 'encircle', when: (c) => !stunned(c) && hunting(c), reason: 'free' },
  { from: 'freeze', to: 'prowl', when: (c) => !stunned(c), reason: 'free' },
  { from: 'flee', to: 'encircle', when: (c) => c.mind.fleeDone && hunting(c), reason: 'regroup' },
  { from: 'flee', to: 'prowl', when: (c) => c.mind.fleeDone, reason: 'out of the fire' },
  { from: 'prowl', to: 'encircle', when: hunting, reason: 'the pack has you' },
  { from: 'hunt', to: 'prowl', when: (c) => !hunting(c), reason: 'lost you' },
  {
    from: 'encircle',
    to: 'strike',
    when: (c) => c.member.pack.striker === c.member,
    reason: 'strike',
  },
  { from: 'strike', to: 'regroup', when: (c) => c.mind.strikeDone, reason: 'hit and run' },
  { from: 'regroup', to: 'encircle', when: (c) => c.mind.regroupDone, reason: 'back in the ring' },
];

export function createPishachMind(): PishachMind {
  return {
    aim: { x: 0, y: 0, z: 0, trailAgeS: 0 },
    scent: { x: 0, y: 0, z: 0, tS: 0 },
    scratch: { x: 0, y: 0, z: 0 },
    pathEnd: { x: 0, z: 0 },
    hasPathEnd: false,
    nextPlanAtS: 0,
    nextLegAtS: 0,
    nextScreechAtS: 0,
    screechUntilS: 0,
    strikeUntilS: 0,
    strikeDone: false,
    lastHit: null,
    nextRepathAtS: 0,
    regroupDone: false,
    fleeDone: false,
    fleeUntilS: 0,
    frozenByBeam: false,
    lit: false,
    retreatReason: 'dawn',
    gone: false,
  };
}

/**
 * A Pishach's brain over its sim, the world and its pack (`member` of `reg`, joined by the kind).
 * `onState` hears every leaf change in order (the runtime emits `creature:state-changed`); the
 * sim's `state` and `label` follow the machine.
 */
export function createPishachBrain(
  sim: CreatureSim,
  world: CreatureWorld,
  t: PishachTuning,
  reg: PackRegistry,
  member: PackMember,
  onState?: (from: PishachState, to: PishachState, reason: string) => void,
): PishachBrain {
  const mind = createPishachMind();
  let machine: Hfsm<PishachState, PishachCtx> | null = null;
  const ctx: PishachCtx = {
    sim,
    world,
    t,
    mind,
    member,
    reg,
    leafEnters: 0,
    hfsm: () => machine as Hfsm<PishachState, PishachCtx>,
    enteredAtS: () => world.nowS() - (machine as Hfsm<PishachState, PishachCtx>).timeIn(),
  };
  const states = STATES.map(
    (s): StateDef<PishachState, PishachCtx> =>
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
  const hfsm = createHfsm<PishachState, PishachCtx>({
    states,
    transitions: TRANSITIONS,
    initial: 'prowl',
  });
  machine = hfsm;
  let reported = 0;
  const sync = (): void => {
    sim.state = hfsm.state;
    sim.label = hfsm.label();
    const fresh = ctx.leafEnters - reported;
    if (fresh <= 0 || !onState) {
      reported = ctx.leafEnters;
      return;
    }
    reported = ctx.leafEnters;
    const h = hfsm.history();
    for (let i = Math.max(0, h.length - fresh); i < h.length; i++) {
      const e = h[i];
      if (e) onState(e.from, e.to, e.reason);
    }
  };
  sim.state = hfsm.state;
  sim.label = hfsm.label();
  const leave = (reason: 'repelled' | 'withdrawn'): void => {
    mind.retreatReason = reason;
    hfsm.go('retreat', ctx, reason);
    sync();
  };
  return {
    hfsm,
    ctx,
    tick(dtS) {
      if (mind.gone) return;
      tickPack(ctx, world.nowS());
      hfsm.tick(ctx, dtS);
      sync();
    },
    repel() {
      if (!mind.gone) leave('repelled');
    },
    withdraw() {
      const s = hfsm.state;
      if (mind.gone || s === 'retreat' || hfsm.is('hunt') || s === 'freeze' || s === 'flee') {
        return false;
      }
      leave('withdrawn');
      return true;
    },
  };
}

/** The pack's tick, the beam's freeze and the light's slowing, before the machine. */
function tickPack(c: PishachCtx, now: number): void {
  const { sim, world, t, mind, reg, member } = c;
  reg.tick(member, world);
  if (reg.beam.targetId === sim.id && now >= sim.stunnedUntilS && sim.state !== 'retreat') {
    // GDD §8.2: the focus beam freezes one for 3 s.
    mind.frozenByBeam = true;
    world.stun(sim, t.beamFreezeS, 'beam');
    reg.froze(member, now);
  }
  mind.lit = isLit(sim, world, t);
  sim.speedScale = mind.lit ? t.litSpeedScale : 1;
}
