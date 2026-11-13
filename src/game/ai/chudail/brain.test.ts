import { CHUDAIL_TUNING } from '@content/creatures/chudail';
import { setPath, stepMover } from '@engine/ai/steering';
import { describe, expect, it } from 'vitest';
import type { CreatureWorld, HideSpotRef } from '../creature';
import { createCreatureSim, createPlayerView } from '../creature';
import { createPlayerHabits } from '../habits';
import { remember, updateAwareness } from '../memory';
import type { ChudailState } from './brain';
import { createChudailBrain, gentleMover, isActiveHour } from './brain';

const T = CHUDAIL_TUNING;
const DT = 0.1;

/** An open plane: every point is on the mesh, paths are straight lines. */
function fakeWorld(spots: HideSpotRef[] = []) {
  const calls = { cries: 0, searched: [] as { id: string; found: boolean }[], caught: 0, gone: '' };
  let now = 0;
  let hour = 22;
  let roll = 0.99;
  const world: CreatureWorld = {
    player: createPlayerView(),
    habits: createPlayerHabits(),
    nowS: () => now,
    hour: () => hour,
    rand: () => roll,
    pathTo: (sim, x, y, z) => {
      setPath(sim.mover, [{ x, y, z, link: null }]);
      return true;
    },
    pointNear: (x, y, z, _r, out) => {
      out.x = x;
      out.y = y;
      out.z = z;
      return true;
    },
    hideSpotsNear: (x, z, r, out) => {
      let n = 0;
      for (const s of spots) if (Math.hypot(s.x - x, s.z - z) <= r) out[n++] = s;
      out.length = n;
      return n;
    },
    cry: () => {
      calls.cries++;
    },
    searched: (_sim, s, found) => {
      calls.searched.push({ id: s.id, found });
    },
    catchPlayer: () => {
      calls.caught++;
      world.player.alive = false;
    },
    hitPlayer: () => {
      calls.caught++;
      world.player.alive = false;
      return 'killed';
    },
    despawn: (_sim, reason) => {
      calls.gone = reason;
    },
    warded: () => false,
    stun: () => {},
  };
  return {
    world,
    calls,
    advance: (dt: number) => {
      now += dt;
    },
    setHour: (h: number) => {
      hour = h;
    },
    setRoll: (r: number) => {
      roll = r;
    },
  };
}

type Rig = ReturnType<typeof rig>;

function rig(spots: HideSpotRef[] = []) {
  const fw = fakeWorld(spots);
  const sim = createCreatureSim('creature:chudail-1', 'chudail');
  sim.lod = 'near';
  const log: string[] = [];
  const brain = createChudailBrain(sim, fw.world, T, (from, to, reason) => {
    log.push(`${from}>${to}`);
    void reason;
  });
  return { ...fw, sim, brain, log };
}

/**
 * Steps the brain, the mover and a scripted perception for `seconds`: `sees` / `hears` say what
 * she perceives each tick (sight puts the player in `lastKnown`).
 */
function run(
  r: Rig,
  seconds: number,
  perceive: { sees?: boolean; hears?: boolean } = {},
  until?: (s: ChudailState) => boolean,
): void {
  const steps = Math.round(seconds / DT);
  const p = r.world.player;
  for (let i = 0; i < steps; i++) {
    r.advance(DT);
    const sees = (perceive.sees ?? false) && p.hidden === null;
    const heard = perceive.hears ? 1 : 0;
    r.sim.seesPlayer = sees;
    if (sees) remember(r.sim.memory, 'seen', p.x, p.y, p.z, r.world.nowS());
    else if (heard) remember(r.sim.memory, 'heard', p.x, p.y, p.z, r.world.nowS());
    updateAwareness(r.sim.memory, T.awareness, sees ? 1 : 0, heard, DT);
    r.brain.tick(DT);
    stepMover(T.mover, r.sim.mover, DT);
    if (until?.(r.brain.hfsm.state)) return;
  }
}

const almirah: HideSpotRef = {
  id: 'poi:bazaar/hide:almirah',
  kind: 'almirah',
  x: 4,
  y: 0,
  z: -22,
  frontX: 4,
  frontZ: -21,
};

describe('the Chudail brain', () => {
  it('starts wandering', () => {
    const r = rig();
    r.world.player.z = -40;
    run(r, 1);
    expect(r.brain.hfsm.state).toBe('wander');
    expect(r.sim.label).toBe('roam/wander');
  });

  it('noise → investigate → sight → chase → hide → search → lose → wander, then learns the spot', () => {
    const r = rig([almirah]);
    const p = r.world.player;
    p.x = 0;
    p.z = -20;
    run(r, 0.5);
    // A noise (a sprint's footfalls): suspicious, she goes to look.
    run(r, 0.2, { hears: true }, (s) => s === 'investigate');
    expect(r.brain.hfsm.state).toBe('investigate');
    // She sees the player: awareness fills, she gives chase.
    run(r, 3, { sees: true }, (s) => s === 'chase');
    expect(r.brain.hfsm.state).toBe('chase');
    expect(r.sim.mover.mode === 'run' || r.sim.mover.mode === 'sprint').toBe(true);
    // The player hides in the almirah out of her sight: she searches near where she lost them.
    p.x = almirah.x;
    p.z = almirah.z;
    p.hidden = almirah;
    run(r, 1, {}, (s) => s === 'search');
    expect(r.brain.hfsm.state).toBe('search');
    // The roll fails her learned chance (20 % with nothing learned): she doesn't open it, sweeps,
    // gives up.
    run(r, 60, {}, (s) => s === 'wander');
    expect(r.brain.hfsm.state).toBe('wander');
    expect(r.calls.searched).toEqual([]);
    expect(r.world.habits.hidesFooled.almirah).toBe(1);
    expect(r.world.habits.fooledSpots.has(almirah.id)).toBe(true);
    expect(r.log).toEqual([
      'wander>investigate',
      'investigate>chase',
      'chase>search',
      'search>wander',
    ]);

    // The second time she remembers the spot: she opens it and pulls the player out.
    r.sim.mover.x = 0;
    r.sim.mover.z = 0;
    p.hidden = null;
    p.x = 0;
    p.z = -20;
    run(r, 3, { sees: true }, (s) => s === 'chase');
    expect(r.brain.hfsm.state).toBe('chase');
    p.x = almirah.x;
    p.z = almirah.z;
    p.hidden = almirah;
    run(r, 40, {}, (s) => s === 'catch');
    expect(r.calls.searched).toEqual([{ id: almirah.id, found: true }]);
    expect(r.brain.hfsm.state).toBe('catch');
    expect(r.calls.caught).toBe(1);
  });

  it('checks a spot she saw the player enter, first', () => {
    const r = rig([almirah]);
    const p = r.world.player;
    p.z = -20;
    run(r, 3, { sees: true }, (s) => s === 'chase');
    r.sim.memory.seenEntering.set(almirah.id, r.world.nowS());
    p.x = almirah.x;
    p.z = almirah.z;
    p.hidden = almirah;
    run(r, 40, {}, (s) => s === 'catch');
    expect(r.calls.searched[0]).toEqual({ id: almirah.id, found: true });
  });

  it('searches a spot she heard breathing in, straight from wandering (P14.7)', () => {
    const r = rig([almirah]);
    const p = r.world.player;
    p.x = almirah.x;
    p.z = almirah.z;
    p.hidden = almirah;
    run(r, 1);
    expect(r.brain.hfsm.state).toBe('wander');
    // The runtime heard their breath from the spot: where it came from, and the spot itself.
    remember(r.sim.memory, 'heard', almirah.frontX, 0, almirah.frontZ, r.world.nowS());
    r.sim.memory.seenEntering.set(almirah.id, r.world.nowS());
    run(r, 40, {}, (s) => s === 'catch');
    expect(r.log).toContain('wander>search');
    expect(r.calls.searched[0]).toEqual({ id: almirah.id, found: true });
  });

  it('catches a player in reach and in sight', () => {
    const r = rig();
    const p = r.world.player;
    p.z = -6;
    run(r, 8, { sees: true }, (s) => s === 'catch');
    expect(r.brain.hfsm.state).toBe('catch');
    expect(r.calls.caught).toBe(1);
  });

  it('does not catch while a bell stuns her', () => {
    const r = rig();
    const p = r.world.player;
    p.z = -1;
    r.sim.stunnedUntilS = 1e9;
    run(r, 4, { sees: true });
    expect(r.calls.caught).toBe(0);
    r.sim.stunnedUntilS = 0;
    run(r, 8, { sees: true }, (s) => s === 'catch');
    expect(r.calls.caught).toBe(1);
  });

  it('lures from ahead of the player and cries', () => {
    const r = rig();
    const p = r.world.player;
    p.z = -30;
    r.setRoll(0); // every roll passes: the first leg's end lures
    run(r, 30, {}, (s) => s === 'lure');
    expect(r.brain.hfsm.state).toBe('lure');
    run(r, 3);
    expect(r.calls.cries).toBeGreaterThan(0);
    // The cry comes from ahead of the player (yaw 0 faces −z).
    expect(r.brain.ctx.mind.lurePoint.z).toBeLessThan(p.z);
  });

  it('retreats at dawn and is gone; iron repels her', () => {
    const r = rig();
    r.world.player.z = -40;
    run(r, 1);
    r.setHour(5);
    run(r, 20, {}, () => r.calls.gone !== '');
    expect(r.calls.gone).toBe('dawn');

    const r2 = rig();
    r2.world.player.z = -3;
    run(r2, 1);
    r2.brain.repel();
    expect(r2.brain.hfsm.state).toBe('retreat');
    run(r2, 20, {}, () => r2.calls.gone !== '');
    expect(r2.calls.gone).toBe('repelled');
  });

  it('knows her hours (wrapping midnight) and slows in gentle mode', () => {
    expect(isActiveHour(20, T.activeHours)).toBe(true);
    expect(isActiveHour(2, T.activeHours)).toBe(true);
    expect(isActiveHour(4.6, T.activeHours)).toBe(false);
    expect(isActiveHour(12, T.activeHours)).toBe(false);
    const g = gentleMover(T);
    expect(g.speedsMps.run).toBeCloseTo(T.mover.speedsMps.run * T.gentleChaseScale);
    expect(g.speedsMps.walk).toBe(T.mover.speedsMps.walk);
  });
});
