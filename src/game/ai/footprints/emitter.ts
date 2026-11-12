import type { FootprintsTuning } from '@content/tuning/footprints';
import type { SurfaceId } from '@content/world/surfaces';
import type { CreatureSim } from '../creature';
import type { FootPlacement } from './stride';
import { placeFoot, stepLength, yawAlong } from './stride';
import { printStrength, surfaceTakesPrints } from './surface-rule';
import type { FootprintTrail, FootSide } from './trail';
import { LEFT_FOOT } from './trail';

/** The ground a probe found: its height and its normal (unit, up-facing). */
export type GroundHit = { y: number; nx: number; ny: number; nz: number };

/**
 * Finds the ground under (x, z) near height `yRef` (her feet): fills `out` and returns true where
 * there is ground a print can lie on (in the open world: the terrain, not a floor, a porch or a
 * rock), false otherwise.
 */
export type GroundProbe = (x: number, yRef: number, z: number, out: GroundHit) => boolean;

export type FootprintStats = {
  /** Prints laid since mount (or the last `clear`). */
  emitted: number;
  /** Steps that left no print: a surface that never takes one (or none), too dry, no ground. */
  readonly refused: { surface: number; dry: number; ground: number };
};

export type FootprintEmitterDeps = {
  readonly trail: FootprintTrail;
  readonly tuning: FootprintsTuning;
  readonly probe: GroundProbe;
  /** The ground's surface under (x, z), or null where none takes prints (a road, test levels). */
  readonly surfaceAt: (x: number, z: number) => SurfaceId | null;
  /** 0–1, the ground's wetness now. */
  readonly wetness: () => number;
};

export type FootprintEmitter = {
  readonly stats: FootprintStats;
  /**
   * Steps every near creature's walk to where its mover is now and lays the prints that fell due
   * (one per step of travelled distance, feet alternating), stamped `nowS`.
   */
  step(creatures: readonly CreatureSim[], nowS: number): void;
  /**
   * Lays the prints of a straight walk from (x0, z0) to (x1, z1) at `speedMps`, as if she walked
   * it, through the same rules (debug: `__DS__.footprints.trail`). `yRef` gives the height to
   * probe from at a point. Returns how many were laid.
   */
  walkLine(
    x0: number,
    z0: number,
    x1: number,
    z1: number,
    speedMps: number,
    yRef: (x: number, z: number) => number,
    nowS: number,
  ): number;
  /** Forgets every walk in progress and zeroes the stats. */
  reset(): void;
};

/** One creature's walk: where it was last frame, how far to its next print, which foot is next. */
type Walk = {
  active: boolean;
  x: number;
  z: number;
  toNextM: number;
  foot: FootSide;
  seen: number;
};

/**
 * The emitter (P13.8, ARCHITECTURE §15): turns near creatures' movement into backward prints on
 * the ground that takes them. Allocation-free per frame (a walk is created once per creature).
 */
export function createFootprintEmitter(deps: FootprintEmitterDeps): FootprintEmitter {
  const { trail, tuning, probe, surfaceAt, wetness } = deps;
  const stats: FootprintStats = { emitted: 0, refused: { surface: 0, dry: 0, ground: 0 } };
  const walks = new Map<string, Walk>();
  const place: FootPlacement = { x: 0, z: 0, yawRad: 0 };
  const hit: GroundHit = { y: 0, nx: 0, ny: 1, nz: 0 };
  let stamp = 0;

  /** A foot lands with her at (x, z) going along `travelYawRad`: a print if the ground takes it. */
  const land = (
    x: number,
    yRef: number,
    z: number,
    travelYawRad: number,
    foot: FootSide,
    nowS: number,
  ): boolean => {
    placeFoot(x, z, travelYawRad, foot, tuning.lateralM, place);
    const surface = surfaceAt(place.x, place.z);
    if (!surfaceTakesPrints(surface, tuning)) {
      stats.refused.surface += 1;
      return false;
    }
    const strength = printStrength(surface, wetness(), tuning);
    if (strength <= 0) {
      stats.refused.dry += 1;
      return false;
    }
    if (!probe(place.x, yRef, place.z, hit)) {
      stats.refused.ground += 1;
      return false;
    }
    trail.add(place.x, hit.y, place.z, place.yawRad, hit.nx, hit.ny, hit.nz, foot, nowS, strength);
    stats.emitted += 1;
    return true;
  };

  const restart = (w: Walk, x: number, z: number): void => {
    w.active = true;
    w.x = x;
    w.z = z;
    w.toNextM = tuning.firstStepM;
  };

  const forgetUnseen = (w: Walk, id: string): void => {
    if (w.seen !== stamp) walks.delete(id);
  };

  return {
    stats,
    step(creatures, nowS) {
      stamp += 1;
      for (let i = 0; i < creatures.length; i++) {
        const sim = creatures[i];
        // Only the Chudail's feet point backwards (GDD §8.1); the Pishach leave no tell.
        if (!sim || sim.kind !== 'chudail') continue;
        let w = walks.get(sim.id);
        if (!w) {
          w = { active: false, x: 0, z: 0, toNextM: 0, foot: LEFT_FOOT, seen: 0 };
          walks.set(sim.id, w);
        }
        w.seen = stamp;
        const m = sim.mover;
        // Far creatures have no body; the crawl leaves no prints (tuning): the trail breaks there.
        if (sim.lod !== 'near' || (sim.gait === 'crawl' && !tuning.crawlPrints)) {
          w.active = false;
          continue;
        }
        if (!w.active) {
          restart(w, m.x, m.z);
          continue;
        }
        const dx = m.x - w.x;
        const dz = m.z - w.z;
        const d = Math.hypot(dx, dz);
        if (d > tuning.teleportM) {
          restart(w, m.x, m.z);
          continue;
        }
        if (d < 1e-6) continue;
        const ux = dx / d;
        const uz = dz / d;
        const travel = yawAlong(ux, uz);
        let along = 0;
        while (d - along >= w.toNextM) {
          along += w.toNextM;
          land(w.x + ux * along, m.y, w.z + uz * along, travel, w.foot, nowS);
          w.foot = w.foot === LEFT_FOOT ? 1 : LEFT_FOOT;
          w.toNextM = stepLength(m.speedMps, tuning.step);
        }
        w.toNextM -= d - along;
        w.x = m.x;
        w.z = m.z;
      }
      walks.forEach(forgetUnseen);
    },
    walkLine(x0, z0, x1, z1, speedMps, yRef, nowS) {
      const dx = x1 - x0;
      const dz = z1 - z0;
      const d = Math.hypot(dx, dz);
      if (d < 1e-6) return 0;
      const ux = dx / d;
      const uz = dz / d;
      const travel = yawAlong(ux, uz);
      const step = stepLength(speedMps, tuning.step);
      let foot: FootSide = LEFT_FOOT;
      let laid = 0;
      for (let along = tuning.firstStepM; along <= d; along += step) {
        const x = x0 + ux * along;
        const z = z0 + uz * along;
        if (land(x, yRef(x, z), z, travel, foot, nowS)) laid += 1;
        foot = foot === LEFT_FOOT ? 1 : LEFT_FOOT;
      }
      return laid;
    },
    reset() {
      walks.clear();
      stats.emitted = 0;
      stats.refused.surface = 0;
      stats.refused.dry = 0;
      stats.refused.ground = 0;
    },
  };
}
