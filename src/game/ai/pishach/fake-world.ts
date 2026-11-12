import { setPath } from '@engine/ai/steering';
import type { CreatureSim, CreatureWorld } from '../creature';
import { createCreatureSim, createPlayerView } from '../creature';
import { createPlayerHabits } from '../habits';

/**
 * A fake `CreatureWorld` for the Pishach's unit tests (pack, brain): an open plane where every
 * point is on the mesh and paths are straight lines; diya circles as wards; the wound's rule
 * (the first blow wounds, a second kills, none while stunned). Not used by the game.
 */
export function createFakeWorld() {
  let now = 0;
  let hour = 22;
  let roll = 0.5;
  const wards: { x: number; z: number; r: number }[] = [];
  const calls = {
    hits: [] as { id: string; result: string }[],
    stuns: [] as { id: string; seconds: number; by: string }[],
    gone: [] as { id: string; reason: string }[],
  };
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
    hideSpotsNear: () => 0,
    cry: () => {},
    searched: () => {},
    catchPlayer: () => {
      world.player.alive = false;
    },
    hitPlayer: (sim) => {
      const p = world.player;
      let result: 'wounded' | 'killed' | 'none';
      if (!p.alive || now < sim.stunnedUntilS) result = 'none';
      else if (p.wounded) {
        p.alive = false;
        result = 'killed';
      } else {
        p.wounded = true;
        result = 'wounded';
      }
      calls.hits.push({ id: sim.id, result });
      return result;
    },
    despawn: (sim, reason) => {
      calls.gone.push({ id: sim.id, reason });
    },
    warded: (_sim, x, z) => wards.some((w) => Math.hypot(x - w.x, z - w.z) <= w.r),
    stun: (sim, seconds, by) => {
      sim.holdUntilS = Math.max(sim.holdUntilS, now + seconds);
      sim.stunnedUntilS = Math.max(sim.stunnedUntilS, now + seconds);
      sim.mover.speedMps = 0;
      sim.action = 'none';
      calls.stuns.push({ id: sim.id, seconds, by });
    },
  };
  return {
    world,
    calls,
    wards,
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

export type FakeWorld = ReturnType<typeof createFakeWorld>;

/** A near Pishach sim at (x, z). */
export function pishachAt(n: number, x: number, z: number): CreatureSim {
  const sim = createCreatureSim(`creature:pishach-${n}`, 'pishach');
  sim.lod = 'near';
  sim.mover.x = x;
  sim.mover.z = z;
  return sim;
}
