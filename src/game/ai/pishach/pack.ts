import type { PishachTuning } from '@content/creatures/pishach';
import { PISHACH_TUNING } from '@content/creatures/pishach';
import { AI_TUNING } from '@content/tuning/ai';
import { FLASHLIGHT_TUNING } from '@content/tuning/flashlight';
import type { ScentPoint, ScentTrail } from '@engine/ai/scent';
import { createScentTrail } from '@engine/ai/scent';
import type { Vec3 } from '@game/events';
import type { CreatureSim, CreatureWorld } from '../creature';
import type { CreatureRuntime } from '../creature-runtime';
import { inBeam, offView } from './light';
import type { AssignScratch } from './ring';
import {
  assignSlots,
  bearing,
  createAssignScratch,
  DEG,
  MAX_RING,
  ringRadius,
  slotOffsetsRad,
  turnToward,
} from './ring';

/**
 * The Pishach pack's coordinator (GDD §8.2, P14.4): packs by id, each with an alpha; the pack's
 * shared knowledge of the player (what any member saw, heard or smelled); the ring round the player
 * (a front hold for the alpha, wide flanks, the rear), slots assigned by each member's bearing and
 * the ring tightening with time; who may strike (one at a time, from outside the player's view,
 * with a cooldown); the focus beam's next victim (one at a time across every pack, with an
 * immunity after); and the player's scent trail (`engine/ai/scent.ts`). One registry per creature
 * runtime, in the kind's closure (`kind.ts`); the brains (`brain.ts`) tick it and read it.
 * Allocation-free per tick (members join and leave rarely).
 */

/** What a member is doing, as its brain tells the coordinator. */
export type MemberStatus = 'prowl' | 'ring' | 'strike' | 'regroup' | 'frozen' | 'flee' | 'retreat';

export type PackMember = {
  readonly sim: CreatureSim;
  readonly pack: Pack;
  status: MemberStatus;
  /** Its ring slot (an index into the ring's offsets; 0 is the front hold), −1: none. */
  slot: number;
  /** Where that slot is now (x, z), written by the coordinator. */
  readonly slotAt: { x: number; z: number };
  /** Its brain's last tick (sim time): a member that stops ticking was despawned. */
  lastTickS: number;
  /** The focus beam can't freeze it again before this. */
  immuneUntilS: number;
};

export type Pack = {
  readonly id: number;
  readonly members: PackMember[];
  alpha: PackMember | null;
  /** Where the pack last knew the player to be, and when (−∞: never). */
  readonly known: { x: number; y: number; z: number; atS: number };
  /** The last time a member had the player: seen, alerted, or smelled close. */
  contactAtS: number;
  /** The last time a member was suspicious of a place (heard, told). */
  suspiciousAtS: number;
  /** Contact held, the player alive and not hidden: the pack hunts. */
  hunting: boolean;
  /** When the ring formed (−1: not hunting); a strike moves it later (the ring loosens). */
  ringSinceS: number;
  /** The ring's front bearing from the player (where the alpha holds) and its radius now. */
  frontRad: number;
  radiusM: number;
  /** The member granted the strike (one at a time), since when, and the earliest next grant. */
  striker: PackMember | null;
  strikeSinceS: number;
  nextStrikeAtS: number;
  updatedAtS: number;
};

export type PackRegistry = {
  readonly packs: readonly Pack[];
  /** The player's scent (one per runtime: every pack smells the same path). */
  readonly trail: ScentTrail;
  /** The focus beam: whom it freezes next (one at a time), and whom it holds until when. */
  readonly beam: { targetId: string | null; frozenId: string | null; frozenUntilS: number };
  /** The latest beam freezes, oldest first (at most `FREEZE_LOG`; debug and tests). */
  readonly freezes: { readonly id: string; readonly atS: number }[];
  /** A new member: into the pack `key` names (`spawnPack`), else the nearest with room, else a new one. */
  join(sim: CreatureSim, key: number | null): PackMember;
  leave(id: string): void;
  member(id: string): PackMember | undefined;
  /**
   * Each member's brain tick, before its machine: records the scent, updates its pack (once per
   * sim tick: knowledge, ring, slots, the strike grant) and picks the beam's victim.
   */
  tick(m: PackMember, world: CreatureWorld): void;
  /** The striker's strike is over (a hit, a miss, frozen, lost): the cooldown starts, the ring loosens. */
  endStrike(m: PackMember, nowS: number, rand: () => number): void;
  /** The beam froze `m` (its brain stunned it): no other for `beamFreezeS`, it is immune after. */
  froze(m: PackMember, nowS: number): void;
  /** Debug: the packs as plain data. */
  snapshot(): PackSnapshot[];
};

export type PackSnapshot = {
  id: number;
  alpha: string | null;
  hunting: boolean;
  radiusM: number;
  frontDeg: number;
  striker: string | null;
  known: [number, number, number] | null;
  members: { id: string; status: MemberStatus; slot: number; slotAt: [number, number] }[];
};

/** Beam freezes remembered for debug. */
const FREEZE_LOG = 16;
/** A pack's update runs once per sim tick however many members tick in it. */
const UPDATE_EPS_S = 0.05;
/** A granted strike not taken up within this (the striker is busy fleeing, frozen) lapses. */
const GRANT_LAPSE_S = 0.6;

export function createPackRegistry(t: PishachTuning = PISHACH_TUNING): PackRegistry {
  const packs: Pack[] = [];
  const byKey = new Map<number, Pack>();
  const byId = new Map<string, PackMember>();
  const trail = createScentTrail(AI_TUNING.scent.capacity);
  const offsets = slotOffsetsRad(t.ring.slotsDeg);
  const scratch: AssignScratch = createAssignScratch();
  const rel = new Float64Array(MAX_RING);
  const current = new Int32Array(MAX_RING);
  const out = new Int32Array(MAX_RING);
  const slotIdx = new Int32Array(MAX_RING);
  const ringed: PackMember[] = [];
  const others: PackMember[] = [];
  const point: ScentPoint = { x: 0, y: 0, z: 0, tS: 0 };
  const beam = {
    targetId: null as string | null,
    frozenId: null as string | null,
    frozenUntilS: 0,
  };
  const sniffEveryS = 1 / AI_TUNING.scent.sampleHz;
  let lastSniffS = Number.NEGATIVE_INFINITY;
  let beamAtS = Number.NEGATIVE_INFINITY;
  let nextId = 1;

  const newPack = (): Pack => {
    const pack: Pack = {
      id: nextId++,
      members: [],
      alpha: null,
      known: { x: 0, y: 0, z: 0, atS: Number.NEGATIVE_INFINITY },
      contactAtS: Number.NEGATIVE_INFINITY,
      suspiciousAtS: Number.NEGATIVE_INFINITY,
      hunting: false,
      ringSinceS: -1,
      frontRad: 0,
      radiusM: t.ring.startM,
      striker: null,
      strikeSinceS: 0,
      nextStrikeAtS: 0,
      updatedAtS: Number.NEGATIVE_INFINITY,
    };
    packs.push(pack);
    return pack;
  };

  const removeMember = (m: PackMember): void => {
    const pack = m.pack;
    const i = pack.members.indexOf(m);
    if (i >= 0) {
      for (let j = i; j < pack.members.length - 1; j++) {
        pack.members[j] = pack.members[j + 1] as PackMember;
      }
      pack.members.length -= 1;
    }
    byId.delete(m.sim.id);
    if (pack.striker === m) pack.striker = null;
    if (pack.alpha === m) pack.alpha = pack.members[0] ?? null;
    if (pack.members.length === 0) {
      const k = packs.indexOf(pack);
      if (k >= 0) packs.splice(k, 1);
      for (const [key, p] of byKey) if (p === pack) byKey.delete(key);
    }
  };

  const know = (pack: Pack, x: number, y: number, z: number, atS: number): void => {
    if (atS <= pack.known.atS) return;
    pack.known.x = x;
    pack.known.y = y;
    pack.known.z = z;
    pack.known.atS = atS;
  };

  /** What the members saw, heard and smelled, pooled (a pack hunts as one). */
  const gather = (pack: Pack, world: CreatureWorld, now: number): void => {
    const p = world.player;
    for (const m of pack.members) {
      const sim = m.sim;
      const mem = sim.memory;
      const lk = mem.lastKnown;
      if (sim.seesPlayer && p.alive) {
        pack.contactAtS = now;
        know(pack, p.x, p.y, p.z, now);
      }
      if (lk) {
        know(pack, lk.x, lk.y, lk.z, lk.atS);
        if (mem.level === 2) pack.contactAtS = Math.max(pack.contactAtS, lk.atS);
        if (mem.level >= 1) pack.suspiciousAtS = Math.max(pack.suspiciousAtS, lk.atS);
      }
      // Close enough to smell them: the freshest trail point is the player (GDD §8.2 scent).
      if (
        sim.lod === 'near' &&
        p.alive &&
        p.hidden === null &&
        trail.freshestNear(sim.mover.x, sim.mover.z, t.scent.contactM, now, t.scent.freshS, point)
      ) {
        pack.contactAtS = now;
        know(pack, point.x, point.y, point.z, point.tS);
      }
    }
  };

  const ring = (pack: Pack, world: CreatureWorld, now: number, dtS: number): void => {
    const R = t.ring;
    const p = world.player;
    const cx = pack.known.x;
    const cz = pack.known.z;
    pack.frontRad = turnToward(pack.frontRad, p.yawRad, R.turnDegPerS * DEG * dtS);
    pack.radiusM = ringRadius(R, now - pack.ringSinceS);
    // Who holds a slot: the near ones not leaving (frozen, fleeing and striking keep theirs).
    ringed.length = 0;
    for (const m of pack.members) {
      if (m.sim.lod === 'near' && m.status !== 'retreat' && ringed.length < MAX_RING)
        ringed.push(m);
      else m.slot = -1;
    }
    const n = ringed.length;
    if (n === 0) return;
    const row = offsets[Math.min(n, offsets.length) - 1] as Float64Array;
    const rows = row.length;
    // The alpha holds the front (slot 0); the others take the slots left, each by its bearing.
    const alpha = pack.alpha && ringed.includes(pack.alpha) ? pack.alpha : null;
    const room = rows - (alpha ? 1 : 0);
    let k = 0;
    for (const m of ringed) {
      if (m === alpha) {
        m.slot = 0;
      } else if (k < room) {
        others[k] = m;
        rel[k] = bearing(cx, cz, m.sim.mover.x, m.sim.mover.z) - pack.frontRad;
        current[k] = m.slot;
        k++;
      } else {
        m.slot = -1; // more members than the table has slots (never with 3–5): it trails
      }
    }
    for (let i = 0; i < k; i++) slotIdx[i] = i + (alpha ? 1 : 0);
    assignSlots(rel, k, row, slotIdx, current, out, R.assignHysteresisDeg * DEG, scratch);
    for (let i = 0; i < k; i++) (others[i] as PackMember).slot = out[i] as number;
    // Each slot's place, pushed out of any ward (a diya's fire) in steps.
    for (const m of ringed) {
      if (m.slot < 0) continue;
      const b = pack.frontRad + (row[m.slot] as number);
      const sx = -Math.sin(b);
      const sz = -Math.cos(b);
      let r = pack.radiusM;
      for (let i = 0; i < R.wardSteps && world.warded(m.sim, cx + sx * r, cz + sz * r); i++) {
        r += R.wardPushM;
      }
      m.slotAt.x = cx + sx * r;
      m.slotAt.z = cz + sz * r;
    }
  };

  /** One strike at a time, from outside the player's view, after a cooldown (GDD §8.2). */
  const grantStrike = (pack: Pack, world: CreatureWorld, now: number): void => {
    const S = t.strike;
    const p = world.player;
    const striker = pack.striker;
    if (striker) {
      if (striker.status !== 'strike' && now - pack.strikeSinceS > GRANT_LAPSE_S) {
        pack.striker = null;
        pack.nextStrikeAtS = now + S.cooldownS.min;
      }
      return;
    }
    const held = now - pack.ringSinceS;
    if (now < pack.nextStrikeAtS || held < S.afterRingS) return;
    const first = pack.members[0];
    // Not into fire: a player in a diya's circle can't be reached.
    if (!first || world.warded(first.sim, p.x, p.z)) return;
    let slotted = 0;
    for (const m of pack.members) if (m.slot >= 0) slotted++;
    const lone = slotted === 1 && held >= S.loneAfterS;
    let best: PackMember | null = null;
    let bestOff = -1;
    for (const m of pack.members) {
      if (m.slot < 0 || m.status !== 'ring') continue;
      if (m === pack.alpha && !lone) continue;
      if (now < m.sim.stunnedUntilS) continue;
      const mx = m.sim.mover.x;
      const mz = m.sim.mover.z;
      if (Math.hypot(mx - p.x, mz - p.z) > pack.radiusM + S.fromExtraM) continue;
      const off = offView(p.x, p.z, p.yawRad, mx, mz);
      if (!lone && off < S.outsideViewDeg * DEG) continue;
      if (off > bestOff) {
        bestOff = off;
        best = m;
      }
    }
    if (best) {
      pack.striker = best;
      pack.strikeSinceS = now;
    }
  };

  const update = (pack: Pack, world: CreatureWorld, now: number): void => {
    const dtS = Math.min(0.5, Math.max(0, now - pack.updatedAtS));
    pack.updatedAtS = now;
    // Members whose brains stopped ticking were despawned (dormant, debug): out of the pack.
    for (let i = pack.members.length - 1; i >= 0; i--) {
      const m = pack.members[i] as PackMember;
      if (now - m.lastTickS > t.pack.staleS) removeMember(m);
    }
    gather(pack, world, now);
    const p = world.player;
    const was = pack.hunting;
    pack.hunting = p.alive && p.hidden === null && now - pack.contactAtS <= t.contact.holdS;
    if (!pack.hunting) {
      pack.ringSinceS = -1;
      pack.striker = null;
      for (const m of pack.members) m.slot = -1;
      return;
    }
    if (!was || pack.ringSinceS < 0) {
      // The ring forms where the alpha is; its front then works round to where the player faces.
      pack.ringSinceS = now;
      const a = pack.alpha?.sim.mover;
      pack.frontRad = a ? bearing(pack.known.x, pack.known.z, a.x, a.z) : p.yawRad;
      pack.nextStrikeAtS = Math.max(pack.nextStrikeAtS, now);
    }
    ring(pack, world, now, dtS);
    grantStrike(pack, world, now);
  };

  /** The focus beam's victim: the nearest member in its cone and reach with a clear line. */
  const pickBeam = (world: CreatureWorld, now: number): void => {
    beam.targetId = null;
    const p = world.player;
    if (!p.torchFocused || !p.alive || now < beam.frozenUntilS) return;
    const B = t.beam;
    const focus = FLASHLIGHT_TUNING.focus;
    const reach = Math.min(B.reachM, focus.rangeM);
    let bestD = Number.POSITIVE_INFINITY;
    for (const pack of packs) {
      for (const m of pack.members) {
        const sim = m.sim;
        if (sim.lod !== 'near' || m.status === 'retreat') continue;
        if (now < m.immuneUntilS || now < sim.stunnedUntilS) continue;
        const d = Math.hypot(sim.mover.x - p.x, sim.mover.z - p.z);
        if (d > reach || d >= bestD) continue;
        if (
          !inBeam(p.x, p.z, p.yawRad, sim.mover.x, sim.mover.z, focus.coneDeg, reach, B.bodyRadiusM)
        ) {
          continue;
        }
        // A clear line: perception's own sight line, or near on open ground (no ray of our own).
        const clear =
          sim.seesPlayer || now - sim.memory.lastSeenAtS <= B.sightGraceS || d <= B.trustM;
        if (!clear) continue;
        bestD = d;
        beam.targetId = sim.id;
      }
    }
  };

  const freezes: { id: string; atS: number }[] = [];
  return {
    packs,
    trail,
    beam,
    freezes,
    join(sim, key) {
      let pack: Pack | undefined;
      if (key !== null) {
        pack = byKey.get(key);
        if (!pack) {
          pack = newPack();
          byKey.set(key, pack);
        }
      } else {
        let bestD = t.pack.joinRadiusM;
        for (const candidate of packs) {
          if (candidate.members.length >= t.pack.max) continue;
          for (const m of candidate.members) {
            const d = Math.hypot(m.sim.mover.x - sim.mover.x, m.sim.mover.z - sim.mover.z);
            if (d <= bestD) {
              bestD = d;
              pack = candidate;
            }
          }
        }
        pack ??= newPack();
      }
      const member: PackMember = {
        sim,
        pack,
        status: 'prowl',
        slot: -1,
        slotAt: { x: sim.mover.x, z: sim.mover.z },
        lastTickS: Number.POSITIVE_INFINITY,
        immuneUntilS: 0,
      };
      pack.members.push(member);
      pack.alpha ??= member;
      byId.set(sim.id, member);
      return member;
    },
    leave(id) {
      const m = byId.get(id);
      if (m) removeMember(m);
      if (beam.targetId === id) beam.targetId = null;
    },
    member: (id) => byId.get(id),
    tick(m, world) {
      const now = world.nowS();
      m.lastTickS = now;
      const p = world.player;
      if (p.alive && (now - lastSniffS >= sniffEveryS || now < lastSniffS)) {
        trail.push(p.x, p.y, p.z, now);
        lastSniffS = now;
      }
      if (now - m.pack.updatedAtS >= UPDATE_EPS_S || now < m.pack.updatedAtS) {
        update(m.pack, world, now);
      }
      if (now !== beamAtS) {
        beamAtS = now;
        pickBeam(world, now);
      }
    },
    endStrike(m, nowS, rand) {
      const pack = m.pack;
      if (pack.striker !== m) return;
      pack.striker = null;
      const c = t.strike.cooldownS;
      pack.nextStrikeAtS = nowS + c.min + (c.max - c.min) * rand();
      // Hit-and-run: the ring opens out by `loosenM`, then tightens again.
      const span = t.ring.startM - t.ring.minM;
      if (pack.ringSinceS >= 0 && span > 0) {
        const back = (t.ring.loosenM / span) * t.ring.tightenS;
        const held = Math.min(nowS - pack.ringSinceS, t.ring.tightenS);
        pack.ringSinceS = nowS - Math.max(0, held - back);
      }
    },
    froze(m, nowS) {
      beam.frozenId = m.sim.id;
      beam.frozenUntilS = nowS + t.beamFreezeS;
      beam.targetId = null;
      m.immuneUntilS = beam.frozenUntilS + t.beam.immuneS;
      freezes.push({ id: m.sim.id, atS: nowS });
      if (freezes.length > FREEZE_LOG) freezes.shift();
    },
    snapshot: () =>
      packs.map((pack) => ({
        id: pack.id,
        alpha: pack.alpha?.sim.id ?? null,
        hunting: pack.hunting,
        radiusM: pack.radiusM,
        frontDeg: pack.frontRad / DEG,
        striker: pack.striker?.sim.id ?? null,
        known: Number.isFinite(pack.known.atS) ? [pack.known.x, pack.known.y, pack.known.z] : null,
        members: pack.members.map((m) => ({
          id: m.sim.id,
          status: m.status,
          slot: m.slot,
          slotAt: [m.slotAt.x, m.slotAt.z],
        })),
      })),
  };
}

/** Where a prowling member heads (`prowlAim`). */
export type ProwlAim = 'known' | 'scent' | 'follow' | 'roam';

/**
 * Where a member of a pack without contact heads (GDD §8.2: they hunt by ear and by scent): the
 * leader (the alpha, or anyone while the alpha is away) goes to a place a member heard or was told
 * of, else runs the player's trail (the freshest point within `pickupM`, then on along it toward
 * its head), else roams (`roam`: the brain picks a leg). The others trail the leader in formation
 * (`follow.offsets`), never on one spot. Writes the place to `out`; for `scent`, `trailAgeS` is the
 * point's age.
 */
export function prowlAim(
  reg: PackRegistry,
  m: PackMember,
  world: CreatureWorld,
  t: PishachTuning,
  out: { x: number; y: number; z: number; trailAgeS: number },
  scratch: ScentPoint,
): ProwlAim {
  const pack = m.pack;
  const now = world.nowS();
  const leader = pack.alpha;
  const leads =
    !leader ||
    leader === m ||
    leader.sim.lod !== 'near' ||
    leader.status === 'retreat' ||
    leader.status === 'flee';
  if (!leads) {
    let index = 0;
    for (const other of pack.members) {
      if (other === m) break;
      if (other !== leader) index++;
    }
    const o = t.follow.offsets[index % t.follow.offsets.length] ?? { side: 0, back: 2 };
    const lm = leader.sim.mover;
    // Forward (−sin ψ, −cos ψ), right (cos ψ, −sin ψ).
    const s = Math.sin(lm.yawRad);
    const c = Math.cos(lm.yawRad);
    out.x = lm.x + c * o.side + s * o.back;
    out.y = lm.y;
    out.z = lm.z - s * o.side + c * o.back;
    return 'follow';
  }
  const fresh = now - t.contact.investigateS;
  if (pack.suspiciousAtS >= fresh && pack.known.atS >= fresh) {
    out.x = pack.known.x;
    out.y = pack.known.y;
    out.z = pack.known.z;
    return 'known';
  }
  const mv = m.sim.mover;
  if (reg.trail.freshestNear(mv.x, mv.z, t.scent.pickupM, now, t.scentS, scratch)) {
    out.trailAgeS = now - scratch.tS;
    if (Math.hypot(scratch.x - mv.x, scratch.z - mv.z) <= t.scent.reachedM) {
      reg.trail.next(scratch.tS, scratch);
    }
    out.x = scratch.x;
    out.y = scratch.y;
    out.z = scratch.z;
    return 'scent';
  }
  return 'roam';
}

/** `spawnPack` hands the pack it is filling to the kind's `createBrain` through this. */
let joining: number | null = null;
let nextKey = 1;

/** The pack key `spawnPack` is spawning into right now, or null (a lone spawn). */
export function packBeingSpawned(): number | null {
  return joining;
}

/**
 * Spawns a pack of `count` (default: the tuning's 3–5) around `at` on the navmesh, one alpha (the
 * first, at `at`; the others `spawnSpreadM` round it); returns their ids. For the Director (GDD
 * §8.2's zones: `PISHACH_ZONES`, Night 2 on).
 */
export function spawnPack(
  runtime: Pick<CreatureRuntime, 'spawn'>,
  at: Vec3,
  rand: () => number,
  count?: number,
): string[] {
  const t = PISHACH_TUNING.pack;
  const n = count ?? t.min + Math.min(t.max - t.min, Math.floor(rand() * (t.max - t.min + 1)));
  const key = nextKey++;
  const ids: string[] = [];
  const turn = rand() * Math.PI * 2;
  for (let i = 0; i < n; i++) {
    const a = turn + ((i - 1) / Math.max(1, n - 1)) * Math.PI * 2;
    const r = i === 0 ? 0 : t.spawnSpreadM * (0.7 + 0.3 * rand());
    joining = key;
    try {
      const sim = runtime.spawn('pishach', {
        x: at.x - Math.sin(a) * r,
        y: at.y,
        z: at.z - Math.cos(a) * r,
      });
      if (sim) ids.push(sim.id);
    } finally {
      joining = null;
    }
  }
  return ids;
}
