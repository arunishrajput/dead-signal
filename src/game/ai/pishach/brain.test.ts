import { PISHACH_TUNING } from '@content/creatures/pishach';
import type { MoverTuning } from '@engine/ai/steering';
import { stepMover } from '@engine/ai/steering';
import { describe, expect, it } from 'vitest';
import type { CreatureSim } from '../creature';
import { createPishachBrain, isActiveHour, isLit } from './brain';
import { createFakeWorld, pishachAt } from './fake-world';
import { createPackRegistry } from './pack';
import { bearing, bearingSpread, DEG } from './ring';

const T = PISHACH_TUNING;
const DT = 0.1;

const scaled = (k: number): MoverTuning => {
  const s = T.mover.speedsMps;
  return {
    ...T.mover,
    speedsMps: {
      still: 0,
      creep: s.creep * k,
      walk: s.walk * k,
      run: s.run * k,
      sprint: s.sprint * k,
    },
  };
};
const MOVERS = new Map<number, MoverTuning>([
  [1, T.mover],
  [T.litSpeedScale, scaled(T.litSpeedScale)],
]);

/** A pack at the given places round a player at the origin facing −z (the first is the alpha). */
function rig(places: [number, number][]) {
  const fw = createFakeWorld();
  const reg = createPackRegistry(T);
  const members = places.map(([x, z], i) => {
    const sim = pishachAt(i + 1, x, z);
    const member = reg.join(sim, 1);
    const log: string[] = [];
    const brain = createPishachBrain(sim, fw.world, T, reg, member, (from, to) => {
      log.push(`${from}>${to}`);
    });
    return { sim, member, brain, log };
  });
  return { fw, reg, members };
}
type Rig = ReturnType<typeof rig>;

/** Brains at 10 Hz, movers stepped as the runtime does (held while stunned, slowed by light). */
function run(r: Rig, seconds: number, each?: () => void): void {
  for (let i = 0; i < Math.round(seconds / DT); i++) {
    r.fw.advance(DT);
    for (const m of r.members) {
      if (r.fw.calls.gone.some((g) => g.id === m.sim.id)) continue;
      m.brain.tick(DT);
      if (r.fw.world.nowS() >= m.sim.holdUntilS) {
        stepMover(MOVERS.get(m.sim.speedScale) ?? T.mover, m.sim.mover, DT);
      }
    }
    each?.();
  }
}

const pos = (s: CreatureSim): [number, number] => [s.mover.x, s.mover.z];

describe('the Pishach brain', () => {
  it('knows its nightly hours', () => {
    expect(isActiveHour(22, T.activeHours)).toBe(true);
    expect(isActiveHour(3, T.activeHours)).toBe(true);
    expect(isActiveHour(12, T.activeHours)).toBe(false);
  });

  it('encircles: each takes its own slot round the player, never two on one spot', () => {
    const r = rig([
      [0, -7],
      [3, -6],
      [-3, -6],
      [5, -4],
      [-5, -4],
    ]);
    run(r, 10);
    for (const m of r.members) {
      expect(m.sim.state).toBe('encircle');
      expect(
        Math.hypot(m.sim.mover.x - m.member.slotAt.x, m.sim.mover.z - m.member.slotAt.z),
      ).toBeLessThan(1.5);
    }
    const sims = r.members.map((m) => m.sim);
    for (let i = 0; i < sims.length; i++) {
      for (let j = i + 1; j < sims.length; j++) {
        const [ax, az] = pos(sims[i] as CreatureSim);
        const [bx, bz] = pos(sims[j] as CreatureSim);
        expect(Math.hypot(ax - bx, az - bz)).toBeGreaterThan(2);
      }
    }
    const spread = bearingSpread(sims.map((s) => bearing(0, 0, s.mover.x, s.mover.z)));
    expect(spread / DEG).toBeGreaterThan(180);
  });

  it('the alpha holds the front and screeches to draw the light', () => {
    const r = rig([
      [0, -7],
      [6, 2],
      [-6, 2],
    ]);
    let screeched = 0;
    run(r, 15, () => {
      if (r.members[0]?.sim.action === 'scream') screeched++;
    });
    expect(screeched).toBeGreaterThan(0);
    const a = r.members[0]?.sim as CreatureSim;
    expect(Math.abs(bearing(0, 0, a.mover.x, a.mover.z)) / DEG).toBeLessThan(20);
    // The others never screech.
    expect(r.members.slice(1).every((m) => m.sim.action !== 'scream')).toBe(true);
  });

  it('freezes in the focus beam for 3 s, one at a time, and not again straight after', () => {
    const r = rig([
      [0, -5], // the alpha, dead ahead in the beam
      [0.4, -7], // behind it, also in the beam
      [4, 6],
    ]);
    const p = r.fw.world.player;
    p.torchLit = true;
    p.torchFocused = true;
    p.light01 = 1;
    const a = r.members[0]?.sim as CreatureSim;
    run(r, DT);
    expect(r.fw.calls.stuns).toEqual([{ id: a.id, seconds: T.beamFreezeS, by: 'beam' }]);
    expect(a.state).toBe('freeze');
    let moved = 0;
    run(r, T.beamFreezeS - 0.3, () => {
      moved = Math.max(moved, a.mover.speedMps);
    });
    expect(moved).toBe(0);
    // One at a time: nothing else froze while it was held.
    expect(r.fw.calls.stuns).toHaveLength(1);
    run(r, 0.5);
    expect(a.state).not.toBe('freeze');
    // Immune for `immuneS` after: the next freeze of the alpha comes no sooner.
    run(r, T.beam.immuneS + 1.5);
    const again = r.fw.calls.stuns.filter((s) => s.id === a.id);
    expect(again.length).toBeGreaterThanOrEqual(1);
    expect(r.fw.calls.stuns.length).toBeGreaterThan(1);
  });

  it('cannot be pinned: after a freeze it is immune for a while', () => {
    const r = rig([[0, -5]]);
    const p = r.fw.world.player;
    p.torchLit = true;
    p.torchFocused = true;
    const times: number[] = [];
    run(r, 12, () => {
      const n = r.fw.calls.stuns.length;
      if (n > times.length) times.push(r.fw.world.nowS());
    });
    expect(times.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < times.length; i++) {
      expect((times[i] as number) - (times[i - 1] as number)).toBeGreaterThanOrEqual(
        T.beamFreezeS + T.beam.immuneS - 0.15,
      );
    }
  });

  it('flees fire: out of a diya circle, then back to the hunt, never back into it', () => {
    const r = rig([
      [0, -6],
      [5, 3],
      [-5, 3],
    ]);
    run(r, 4);
    const m = r.members[1];
    if (!m) throw new Error('no member');
    // A diya lit right where the right-hand one stands.
    r.fw.wards.push({ x: m.sim.mover.x, z: m.sim.mover.z, r: 6 });
    run(r, DT);
    expect(m.sim.state).toBe('flee');
    run(r, T.flee.maxS + 1);
    expect(r.fw.world.warded(m.sim, m.sim.mover.x, m.sim.mover.z)).toBe(false);
    run(r, 8, () => {
      for (const o of r.members) {
        if (o.sim.state === 'flee') continue;
        expect(r.fw.world.warded(o.sim, o.sim.mover.x, o.sim.mover.z)).toBe(false);
      }
    });
    expect(['encircle', 'strike', 'regroup']).toContain(m.sim.state);
    expect(m.log.some((e) => e.endsWith('>flee'))).toBe(true);
  });

  it('is slowed by light: in the torch beam, or seeing a lamp-lit player', () => {
    const r = rig([[0, -6]]);
    const p = r.fw.world.player;
    const s = r.members[0]?.sim as CreatureSim;
    run(r, DT);
    expect(s.speedScale).toBe(1);
    p.torchLit = true;
    expect(isLit(s, r.fw.world, T)).toBe(true);
    run(r, DT);
    expect(s.speedScale).toBe(T.litSpeedScale);
    // The player turns away: out of the beam, and it doesn't see them.
    p.yawRad = Math.PI;
    run(r, DT);
    expect(s.speedScale).toBe(1);
    // No torch, but they stand in a lamp's light where it sees them.
    p.torchLit = false;
    p.light01 = 0.7;
    s.seesPlayer = true;
    expect(isLit(s, r.fw.world, T)).toBe(true);
    p.light01 = 0.05;
    expect(isLit(s, r.fw.world, T)).toBe(false);
  });

  it('hit and run: one strikes from behind and wounds, backs off to the ring; a second blow kills', () => {
    const r = rig([
      [0, -7], // the alpha in front
      [6, 3],
      [-6, 3],
    ]);
    let backedOff = false;
    let striker: CreatureSim | null = null;
    let woundedAt = -1;
    run(r, 40, () => {
      const hits = r.fw.calls.hits;
      if (hits.length === 1 && woundedAt < 0) {
        woundedAt = r.fw.world.nowS();
        striker = r.members.find((m) => m.sim.id === hits[0]?.id)?.sim ?? null;
      }
      if (striker && woundedAt >= 0 && !backedOff) {
        const s = striker as CreatureSim;
        if (Math.hypot(s.mover.x, s.mover.z) > 3.5 && s.state !== 'strike') backedOff = true;
      }
    });
    const hits = r.fw.calls.hits.filter((h) => h.result !== 'none');
    expect(hits.map((h) => h.result)).toEqual(['wounded', 'killed']);
    // Never the alpha (it holds in front, in view).
    expect(hits.every((h) => h.id !== r.members[0]?.sim.id)).toBe(true);
    expect(backedOff).toBe(true);
    // The striker went strike → regroup → encircle.
    const log = r.members.find((m) => m.sim.id === hits[0]?.id)?.log ?? [];
    expect(log).toContain('encircle>strike');
    expect(log).toContain('strike>regroup');
    expect(log).toContain('regroup>encircle');
    // Dead: the pack gives up the hunt.
    expect(r.fw.world.player.alive).toBe(false);
    run(r, 1);
    expect(r.members.every((m) => m.sim.state !== 'strike')).toBe(true);
  });

  it('no blow while stunned: a frozen striker wounds no one', () => {
    const r = rig([
      [0, -7],
      [6, 3],
    ]);
    // A bell holds the whole pack for the strike's window.
    run(r, T.strike.afterRingS + 0.1, () => {
      for (const m of r.members) r.fw.world.stun(m.sim, 1, 'bell');
    });
    expect(r.fw.calls.hits.filter((h) => h.result !== 'none')).toHaveLength(0);
    expect(r.members.every((m) => m.sim.state === 'freeze')).toBe(true);
  });

  it('prowls the scent trail to the player, then encircles', () => {
    // 22 m behind where the player starts: too far to smell them, near enough to find their trail.
    const r = rig([[0, 52]]);
    const p = r.fw.world.player;
    p.x = 2;
    p.z = 30;
    const s = r.members[0]?.sim as CreatureSim;
    let tracked = false;
    // The player walks on north (−z) at 1.4 m/s for 20 s.
    for (let i = 0; i < 40 && s.state === 'prowl'; i++) {
      p.z -= 0.7;
      run(r, 0.5);
      if (s.mover.mode === 'run' || s.mover.mode === 'walk') tracked = true;
    }
    expect(tracked).toBe(true);
    expect(r.members[0]?.log[0]).toBe('prowl>encircle');
    // It came along the trail.
    expect(52 - s.mover.z).toBeGreaterThan(12);
    // Within smelling distance of where the player was a moment ago (a point ≤ `freshS` old).
    const lag = T.scent.freshS * 1.4 + 1;
    expect(Math.hypot(s.mover.x - p.x, s.mover.z - p.z)).toBeLessThanOrEqual(
      T.scent.contactM + lag,
    );
  });

  it('leaves at dawn, when repelled, and withdraws only when not hunting', () => {
    const near = rig([
      [0, -6],
      [5, 3],
    ]);
    run(near, 2);
    expect(near.members[0]?.brain.withdraw()).toBe(false);
    near.fw.setHour(5);
    run(near, T.retreat.maxS + 1);
    expect(near.fw.calls.gone.map((g) => g.reason)).toEqual(['dawn', 'dawn']);
    expect(near.reg.packs).toHaveLength(0);

    const far = rig([[200, 200]]);
    run(far, 1);
    expect(far.members[0]?.sim.state).toBe('prowl');
    expect(far.members[0]?.brain.withdraw()).toBe(true);
    expect(far.members[0]?.sim.state).toBe('retreat');

    const repelled = rig([[0, -6]]);
    repelled.members[0]?.brain.repel();
    run(repelled, T.retreat.maxS + 1);
    expect(repelled.fw.calls.gone).toEqual([{ id: 'creature:pishach-1', reason: 'repelled' }]);
  });
});
