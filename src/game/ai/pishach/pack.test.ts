import { PISHACH_TUNING } from '@content/creatures/pishach';
import { describe, expect, it } from 'vitest';
import type { CreatureSim } from '../creature';
import type { FakeWorld } from './fake-world';
import { createFakeWorld, pishachAt } from './fake-world';
import type { PackMember, PackRegistry } from './pack';
import { createPackRegistry, packBeingSpawned, prowlAim, spawnPack } from './pack';
import { bearing, DEG, wrapAngle } from './ring';

const T = PISHACH_TUNING;
const DT = 0.1;

/** A pack of sims at the given places, joined in order (the first is the alpha). */
function packOf(places: [number, number][]) {
  const fw = createFakeWorld();
  const reg = createPackRegistry(T);
  const key = 1;
  const members = places.map(([x, z], i) => reg.join(pishachAt(i + 1, x, z), key));
  return { fw, reg, members };
}

/** Every member ticks the coordinator once per step, for `seconds`. */
function run(fw: FakeWorld, reg: PackRegistry, members: PackMember[], seconds: number): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    fw.advance(DT);
    for (const m of members) reg.tick(m, fw.world);
  }
}

/** One member sees the player: the pack has contact. */
function sight(sim: CreatureSim, on = true): void {
  sim.seesPlayer = on;
}

describe('pack membership', () => {
  it('makes the first member the alpha and keeps a spawned pack together', () => {
    const { reg, members } = packOf([
      [0, -10],
      [3, -10],
      [-3, -10],
    ]);
    expect(reg.packs).toHaveLength(1);
    expect(reg.packs[0]?.alpha).toBe(members[0]);
    expect(members.every((m) => m.pack === members[0]?.pack)).toBe(true);
  });

  it('puts a lone spawn into the nearest pack with room, else a new one', () => {
    const reg = createPackRegistry(T);
    const a = reg.join(pishachAt(1, 0, 0), null);
    const b = reg.join(pishachAt(2, 5, 0), null);
    const far = reg.join(pishachAt(3, 100, 0), null);
    expect(b.pack).toBe(a.pack);
    expect(far.pack).not.toBe(a.pack);
    expect(far.pack.alpha).toBe(far);
    // A full pack takes no more.
    for (let i = 4; i < 4 + T.pack.max - 2; i++) reg.join(pishachAt(i, 1, 0), null);
    expect(a.pack.members).toHaveLength(T.pack.max);
    const extra = reg.join(pishachAt(99, 1, 1), null);
    expect(extra.pack).not.toBe(a.pack);
  });

  it('drops members that stop ticking (despawned) and promotes a new alpha', () => {
    const { fw, reg, members } = packOf([
      [0, -10],
      [3, -10],
      [-3, -10],
    ]);
    run(fw, reg, members, 0.5);
    const [alpha, second, third] = members as [PackMember, PackMember, PackMember];
    run(fw, reg, [second, third], T.pack.staleS + 0.5);
    expect(second.pack.members).not.toContain(alpha);
    expect(second.pack.alpha).toBe(second);
    reg.leave(second.sim.id);
    expect(third.pack.alpha).toBe(third);
  });

  it('spawnPack spawns 3–5 into one pack, the first at the point as the alpha', () => {
    const reg = createPackRegistry(T);
    const placed: { x: number; z: number; key: number | null }[] = [];
    let n = 0;
    const runtime = {
      spawn: (_kind: string, at?: { x: number; y: number; z: number }) => {
        const sim = pishachAt(++n, at?.x ?? 0, at?.z ?? 0);
        const key = packBeingSpawned();
        placed.push({ x: sim.mover.x, z: sim.mover.z, key });
        reg.join(sim, key);
        return sim;
      },
    };
    for (const roll of [0, 0.5, 0.999]) {
      placed.length = 0;
      const ids = spawnPack(runtime, { x: 10, y: 0, z: 20 }, () => roll);
      expect(ids.length).toBeGreaterThanOrEqual(T.pack.min);
      expect(ids.length).toBeLessThanOrEqual(T.pack.max);
      expect(placed[0]).toMatchObject({ x: 10, z: 20 });
      expect(new Set(placed.map((p) => p.key)).size).toBe(1);
      for (const p of placed.slice(1)) {
        expect(Math.hypot(p.x - 10, p.z - 20)).toBeLessThanOrEqual(T.pack.spawnSpreadM + 1e-9);
      }
    }
    expect(packBeingSpawned()).toBeNull();
    const ids = spawnPack(runtime, { x: 0, y: 0, z: 0 }, () => 0.3, 5);
    expect(ids).toHaveLength(5);
    const pack = reg.member(ids[0] as string)?.pack;
    expect(pack?.alpha?.sim.id).toBe(ids[0]);
    expect(ids.every((id) => reg.member(id)?.pack === pack)).toBe(true);
  });
});

describe('the ring', () => {
  /** Four members round a player at the origin facing −z: alpha ahead, others about. */
  function hunting() {
    const r = packOf([
      [0, -9], // alpha, ahead
      [-8, 1], // on the player's left (+x is right when facing −z)
      [8, 1], // on the right
      [1, 9], // behind
    ]);
    for (const m of r.members) m.status = 'ring';
    sight(r.members[0]?.sim as CreatureSim);
    run(r.fw, r.reg, r.members, DT);
    return r;
  }

  it('gives the alpha the front hold and the others distinct slots by their side', () => {
    const { members } = hunting();
    const [alpha, left, right, rear] = members as PackMember[];
    expect(alpha?.slot).toBe(0);
    // Slots for 4: front 0, left flank +100° (1), right flank −100° (2), rear 180° (3).
    expect(left?.slot).toBe(1);
    expect(right?.slot).toBe(2);
    expect(rear?.slot).toBe(3);
  });

  it('places the slots round the player at the ring radius, never two on one spot', () => {
    const { members } = hunting();
    for (const m of members) {
      expect(Math.hypot(m.slotAt.x, m.slotAt.z)).toBeCloseTo(T.ring.startM, 0);
    }
    for (let i = 0; i < members.length; i++) {
      for (let j = i + 1; j < members.length; j++) {
        const a = members[i] as PackMember;
        const b = members[j] as PackMember;
        expect(Math.hypot(a.slotAt.x - b.slotAt.x, a.slotAt.z - b.slotAt.z)).toBeGreaterThan(3);
      }
    }
  });

  it('tightens with time and turns its front toward where the player faces', () => {
    const { fw, reg, members } = hunting();
    const pack = members[0]?.pack;
    if (!pack) throw new Error('no pack');
    // The player turns to face +x (yaw −90°).
    fw.world.player.yawRad = -Math.PI / 2;
    run(fw, reg, members, T.ring.tightenS);
    expect(pack.radiusM).toBeCloseTo(T.ring.minM);
    expect(wrapAngle(pack.frontRad - fw.world.player.yawRad)).toBeCloseTo(0, 3);
    // The alpha's slot follows the front: now on the player's +x side.
    const a = members[0] as PackMember;
    expect(bearing(0, 0, a.slotAt.x, a.slotAt.z) / DEG).toBeCloseTo(-90, 0);
  });

  it('pushes a slot out of a diya circle', () => {
    const { fw, reg, members } = hunting();
    // Fire round the rear slot (behind the player, +z).
    fw.wards.push({ x: 0, z: T.ring.startM, r: 3 });
    run(fw, reg, members, DT);
    const rear = members[3] as PackMember;
    expect(fw.world.warded(rear.sim, rear.slotAt.x, rear.slotAt.z)).toBe(false);
    expect(Math.hypot(rear.slotAt.x, rear.slotAt.z)).toBeGreaterThan(T.ring.startM + 1);
  });

  it('breaks up when contact is lost', () => {
    const { fw, reg, members } = hunting();
    sight(members[0]?.sim as CreatureSim, false);
    // Out of sight and beyond smelling distance.
    fw.world.player.x = 100;
    // The last smell of them (a trail point fresh for `freshS`), then contact holds `holdS`.
    run(fw, reg, members, T.scent.freshS + T.contact.holdS + 0.5);
    expect(members[0]?.pack.hunting).toBe(false);
    expect(members.every((m) => m.slot === -1)).toBe(true);
  });
});

describe('strikes', () => {
  function ringed() {
    const r = packOf([
      [0, -6], // alpha, in front
      [-6, 0], // left flank: 90° off the view
      [6, 0], // right flank
      [0, 6], // behind
    ]);
    for (const m of r.members) m.status = 'ring';
    sight(r.members[0]?.sim as CreatureSim);
    return r;
  }

  it('grants one strike at a time, after the ring has held, to the one most out of view', () => {
    const { fw, reg, members } = ringed();
    run(fw, reg, members, T.strike.afterRingS - 0.5);
    const pack = members[0]?.pack;
    expect(pack?.striker).toBeNull();
    run(fw, reg, members, 1);
    expect(pack?.striker).toBe(members[3]);
    // Taken up: the others wait, however long it lasts.
    (members[3] as PackMember).status = 'strike';
    run(fw, reg, members, 2);
    expect(pack?.striker).toBe(members[3]);
  });

  it("never grants the alpha (it holds in front) nor anyone in the player's view", () => {
    const { fw, reg, members } = ringed();
    // The player turns to face the rear one: it and the alpha are now in or near their view,
    // the flanks 90° off: a flank strikes.
    fw.world.player.yawRad = Math.PI;
    run(fw, reg, members, T.strike.afterRingS + 0.5);
    const striker = members[0]?.pack.striker;
    expect(striker === members[1] || striker === members[2]).toBe(true);
  });

  it('waits a cooldown after a strike before the next, and loosens the ring', () => {
    const { fw, reg, members } = ringed();
    const pack = members[0]?.pack;
    if (!pack) throw new Error('no pack');
    run(fw, reg, members, 6); // the ring tightens a while
    for (let i = 0; i < 100 && !pack.striker; i++) run(fw, reg, members, DT);
    const striker = pack.striker as PackMember;
    expect(striker).not.toBeNull();
    striker.status = 'strike';
    const before = pack.radiusM;
    fw.setRoll(0);
    reg.endStrike(striker, fw.world.nowS(), fw.world.rand);
    striker.status = 'ring';
    run(fw, reg, members, DT);
    expect(pack.striker).toBeNull();
    // Out by `loosenM` (never wider than it started).
    expect(pack.radiusM).toBeGreaterThan(Math.min(T.ring.startM, before + T.ring.loosenM) - 0.1);
    run(fw, reg, members, T.strike.cooldownS.min - 0.5);
    expect(pack.striker).toBeNull();
    run(fw, reg, members, 1);
    expect(pack.striker).not.toBeNull();
  });

  it('lets a granted strike lapse when the member is busy elsewhere', () => {
    const { fw, reg, members } = ringed();
    run(fw, reg, members, T.strike.afterRingS + 0.2);
    const pack = members[0]?.pack;
    const granted = pack?.striker as PackMember;
    granted.status = 'flee';
    run(fw, reg, members, 1);
    expect(pack?.striker).not.toBe(granted);
  });

  it('does not strike into fire', () => {
    const { fw, reg, members } = ringed();
    fw.wards.push({ x: 0, z: 0, r: 3 });
    run(fw, reg, members, 10);
    expect(members[0]?.pack.striker).toBeNull();
  });
});

describe('the focus beam', () => {
  it('picks the nearest member in the beam, one at a time, with an immunity after', () => {
    const { fw, reg, members } = packOf([
      [0, -6],
      [0.5, -12],
      [8, 0],
    ]);
    const p = fw.world.player;
    p.torchLit = true;
    p.torchFocused = true;
    run(fw, reg, members, DT);
    // The first two are in the beam (straight ahead); the nearest is chosen.
    expect(reg.beam.targetId).toBe(members[0]?.sim.id);
    const first = members[0] as PackMember;
    reg.froze(first, fw.world.nowS());
    first.sim.stunnedUntilS = fw.world.nowS() + T.beamFreezeS;
    expect(reg.freezes.map((f) => f.id)).toEqual([first.sim.id]);
    // While it's frozen, no other.
    run(fw, reg, members, T.beamFreezeS - 0.2);
    expect(reg.beam.targetId).toBeNull();
    // Then the one behind it (12 m: it needs its own sight line), while the first is immune.
    (members[1] as PackMember).sim.seesPlayer = true;
    run(fw, reg, members, 0.4);
    expect(reg.beam.targetId).toBe(members[1]?.sim.id);
    run(fw, reg, members, T.beam.immuneS);
    expect(reg.beam.targetId).toBe(first.sim.id);
  });

  it('needs the focus held, the cone, the reach and a clear line', () => {
    const { fw, reg, members } = packOf([[0, -6]]);
    const p = fw.world.player;
    p.torchLit = true;
    run(fw, reg, members, DT);
    expect(reg.beam.targetId).toBeNull();
    p.torchFocused = true;
    p.yawRad = 20 * DEG; // off to one side: out of the 12° cone
    run(fw, reg, members, DT);
    expect(reg.beam.targetId).toBeNull();
    p.yawRad = 0;
    const m = (members[0] as PackMember).sim;
    // Beyond trust range it needs its own sight line.
    m.mover.z = -15;
    run(fw, reg, members, DT);
    expect(reg.beam.targetId).toBeNull();
    m.seesPlayer = true;
    run(fw, reg, members, DT);
    expect(reg.beam.targetId).toBe(m.id);
    m.mover.z = -(T.beam.reachM + 1);
    run(fw, reg, members, DT);
    expect(reg.beam.targetId).toBeNull();
  });
});

describe('scent and prowling', () => {
  const out = { x: 0, y: 0, z: 0, trailAgeS: 0 };
  const point = { x: 0, y: 0, z: 0, tS: 0 };

  it("records the player's path at the trail's rate", () => {
    const { fw, reg, members } = packOf([[100, 100]]);
    run(fw, reg, members, 5);
    // 2 Hz for 5 s.
    expect(reg.trail.length).toBeGreaterThanOrEqual(9);
    expect(reg.trail.length).toBeLessThanOrEqual(11);
  });

  it('runs the trail toward its head, and roams without one', () => {
    const { fw, reg, members } = packOf([[0, 0]]);
    const alpha = members[0] as PackMember;
    const p = fw.world.player;
    // The player walked from (0, −20) north to (0, −40) over 10 s; the alpha is 22 m from the head.
    p.z = -20;
    for (let i = 0; i < 20; i++) {
      p.z = -20 - i;
      run(fw, reg, members, 0.5);
    }
    alpha.sim.mover.z = -18;
    expect(prowlAim(reg, alpha, fw.world, T, out, point)).toBe('scent');
    // The freshest point within its pickup radius: well up the trail, toward the head.
    expect(out.z).toBeLessThan(-35);
    // Far from any trail: it roams.
    alpha.sim.mover.x = 200;
    expect(prowlAim(reg, alpha, fw.world, T, out, point)).toBe('roam');
  });

  it('goes to look at a place a member heard', () => {
    const { fw, reg, members } = packOf([[50, 50]]);
    const alpha = members[0] as PackMember;
    fw.world.player.x = 500;
    run(fw, reg, members, DT);
    const mem = alpha.sim.memory;
    mem.level = 1;
    mem.lastKnown = { x: 60, y: 0, z: 40, atS: fw.world.nowS(), kind: 'heard' };
    run(fw, reg, members, DT);
    expect(prowlAim(reg, alpha, fw.world, T, out, point)).toBe('known');
    expect(out).toMatchObject({ x: 60, z: 40 });
  });

  it('trails the alpha in formation, each follower on its own spot', () => {
    const { fw, reg, members } = packOf([
      [0, 0],
      [1, 1],
      [-1, 1],
      [0, 2],
    ]);
    fw.world.player.x = 500;
    run(fw, reg, members, DT);
    const spots = members.slice(1).map((m) => {
      expect(prowlAim(reg, m, fw.world, T, out, point)).toBe('follow');
      return [out.x, out.z] as const;
    });
    for (let i = 0; i < spots.length; i++) {
      const [x, z] = spots[i] as readonly [number, number];
      // Behind the alpha (it faces −z: behind is +z).
      expect(z).toBeGreaterThan(0.5);
      for (let j = i + 1; j < spots.length; j++) {
        const [x2, z2] = spots[j] as readonly [number, number];
        expect(Math.hypot(x - x2, z - z2)).toBeGreaterThan(1.5);
      }
    }
  });
});
