import type { PishachTuning } from '@content/creatures/pishach';
import type { CreatureBrain, CreatureSim, CreatureWorld } from '../creature';

/**
 * The Pishach's brain (GDD §8.2). P14.2b's stand-in so the kind exists in the runtime: it walks
 * short legs about where it was spawned and leaves at dawn, when repelled or withdrawn. P14.4
 * replaces it with the pack's (alpha, flank, encircle), the light aversion, the scent and the
 * wounding blow.
 */
export function createPishachBrain(
  sim: CreatureSim,
  world: CreatureWorld,
  t: PishachTuning,
  onState?: (from: string, to: string, reason: string) => void,
): CreatureBrain {
  const home = { x: sim.mover.x, y: sim.mover.y, z: sim.mover.z };
  const scratch = { x: 0, y: 0, z: 0 };
  let nextLegAtS = 0;
  let leaving = false;
  const go = (to: string, reason: string): void => {
    const from = sim.state;
    if (from === to) return;
    sim.state = to;
    sim.label = to;
    onState?.(from, to, reason);
  };
  const isActive = (h: number): boolean =>
    t.activeHours.fromHour <= t.activeHours.untilHour
      ? h >= t.activeHours.fromHour && h < t.activeHours.untilHour
      : h >= t.activeHours.fromHour || h < t.activeHours.untilHour;
  const leave = (reason: 'dawn' | 'repelled' | 'withdrawn'): void => {
    leaving = true;
    go('retreat', reason);
    world.despawn(sim, reason);
  };
  go('wander', 'spawned');
  return {
    tick() {
      if (leaving) return;
      if (!isActive(world.hour())) {
        leave('dawn');
        return;
      }
      const m = sim.mover;
      if (world.nowS() < nextLegAtS || !(m.arrived || m.pathCount === 0)) return;
      nextLegAtS = world.nowS() + 3 + world.rand() * 4;
      m.mode = 'walk';
      if (world.pointNear(home.x, home.y, home.z, 12, scratch)) {
        world.pathTo(sim, scratch.x, scratch.y, scratch.z);
      }
    },
    repel() {
      leave('repelled');
    },
    withdraw() {
      leave('withdrawn');
      return true;
    },
  };
}
