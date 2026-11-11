import type { NavTuning } from '@content/tuning/nav';
import type { NavBuildConfig } from '@engine/nav/config';
import { tileIndex, tileInputRect, tileRect } from '@engine/nav/config';
import type { NavWorld } from '@engine/nav/nav-world';
import type { NavShapeSet } from '@engine/nav/shapes';
import type { NavTileJob, NavTileResult } from '@engine/nav/tile-jobs';
import { unpackTile } from '@engine/nav/tile-pack';
import type { NavMeshTile } from 'navcat';
import { getTileAt } from 'navcat';
import type { NavStepKind, NavStepTimes } from './nav-step-times';
import { createStepTimes } from './nav-step-times';

/** What tells the streamer a tile's collision geometry is in place. */
export type NavTileSource = {
  /** The ground's collider exists under (x, z) (the terrain's heightfield; always in test levels). */
  groundReady(x: number, z: number): boolean;
  /** Something that should stand in the rect hasn't its colliders yet (a near POI's). */
  pending(x0: number, z0: number, x1: number, z1: number): boolean;
  /** Physics steps so far (Rapier's queries see a collider a step after it moved). */
  steps(): number;
  /** The tile exists in the world's grid (neighbours past the edge never get ground). */
  inGrid(tx: number, tz: number): boolean;
};

/** Reads one tile's shapes, a slice at a time. */
export type NavGatherJob = {
  /** Gathers until `deadline` (`now()` ms); the shapes once done, else null (call again). */
  step(deadline: number): NavShapeSet | null;
};
export type NavGatherer = (tx: number, tz: number) => NavGatherJob;
export type NavTilePoster = (job: NavTileJob, signal: AbortSignal) => Promise<NavTileResult>;

export type NavTileStats = NavStepTimes & {
  /** Tiles in the navmesh (with polygons), empty ones, and wanted ones not built (or rebuilding). */
  readonly built: number;
  readonly empty: number;
  readonly pending: number;
  readonly inFlight: number;
  readonly failed: number;
  readonly rebuilds: number;
};

export type NavTiles = {
  /** Refreshes the ring of wanted tiles round (x, z): new ones queued, far ones marked to go. */
  ring(x: number, z: number): void;
  /** One frame's work within the budget: drops, built tiles in, the next tile's gather. */
  frame(): void;
  /** The geometry in the rect changed (a POI's colliders came or went): rebuild what it touches. */
  invalidate(x0: number, z0: number, x1: number, z1: number): void;
  /** Wanted tiles and their state, nearest first (debug). */
  list(): { tx: number; tz: number; state: string; distanceM: number }[];
  stats(): NavTileStats;
  /** Zeroes the timings (to measure after warm-up). */
  resetStats(): void;
  /** Cancels the work in flight and takes every tile out. */
  dispose(): void;
};

type Entry = {
  readonly tx: number;
  readonly tz: number;
  distanceM: number;
  /** Past the radius plus hysteresis: taken out by the next frame with room. */
  dropping: boolean;
  /** Needs a (re)build. */
  dirty: boolean;
  /** Steps when its geometry was seen in place since it last changed; −1 not yet. */
  readyAt: number;
  /** Neighbours (bit per `NEIGHBOURS` entry) whose ground wasn't there at the last gather. */
  missing: number;
  seq: number;
  gather: NavGatherJob | null;
  controller: AbortController | null;
  /** A built tile waiting to go in, and its unpacked form (null: empty; undefined: not yet). */
  result: NavTileResult | null;
  unpacked: NavMeshTile | null | undefined;
  placed: boolean;
};

const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1],
];

const isAbort = (error: unknown): boolean =>
  error instanceof DOMException && error.name === 'AbortError';

/**
 * The navmesh's tiles round the player (P13.1, ARCHITECTURE §15): one per chunk within the build
 * radius, dropped past it plus the hysteresis. A tile is gathered once its geometry has been in
 * place for `settleSteps` physics steps, built in the worker, and added on the main thread. A
 * tile built while a neighbour had no ground is rebuilt once that neighbour's own tile is wanted
 * and has ground (else the border's erosion leaves a gap between the two).
 *
 * Main-thread work stays within `budgetMs` a frame as atomic steps (a drop, an unpack, an add, a
 * replace, a gather's start, a gather slice), each run only while its measured cost still fits;
 * the first step of a frame always runs, so work never stalls. A replace (a rebuild) swaps the
 * tile in one step, so no frame is without it; its removal is the costly half (navcat's link
 * disconnection walks every neighbour's polygons).
 */
export function createNavTiles(deps: {
  readonly world: NavWorld;
  readonly config: NavBuildConfig;
  readonly tuning: NavTuning['stream'];
  readonly source: NavTileSource;
  readonly gather: NavGatherer;
  readonly post: NavTilePoster;
  readonly now?: () => number;
  readonly onError?: (message: string) => void;
}): NavTiles {
  const { world, config, tuning, source, post } = deps;
  const now = deps.now ?? (() => performance.now());
  const times = createStepTimes(tuning.budgetMs);
  const entries = new Map<number, Entry>();
  const key = (tx: number, tz: number): number => tz * 65_536 + tx;
  const rect = { x0: 0, z0: 0, x1: 0, z1: 0 };
  let seq = 0;
  let failed = 0;
  let rebuilds = 0;
  let disposed = false;

  const distanceTo = (tx: number, tz: number, x: number, z: number): number => {
    tileRect(config, tx, tz, rect);
    const dx = Math.max(rect.x0 - x, 0, x - rect.x1);
    const dz = Math.max(rect.z0 - z, 0, z - rect.z1);
    return Math.hypot(dx, dz);
  };
  const centreReady = (tx: number, tz: number): boolean => {
    tileRect(config, tx, tz, rect);
    return source.groundReady((rect.x0 + rect.x1) / 2, (rect.z0 + rect.z1) / 2);
  };
  /** Neighbours without ground (bits); with `wanted`, only those whose tile is wanted now. */
  const neighbours = (e: Entry, wanted: boolean): number => {
    let bits = 0;
    for (let i = 0; i < NEIGHBOURS.length; i++) {
      const [dx = 0, dz = 0] = NEIGHBOURS[i] ?? [];
      const nx = e.tx + dx;
      const nz = e.tz + dz;
      if (!source.inGrid(nx, nz)) continue;
      if (wanted ? entries.has(key(nx, nz)) : !centreReady(nx, nz)) bits |= 1 << i;
    }
    return bits;
  };
  const markDirty = (e: Entry): void => {
    if (e.placed || e.controller) rebuilds++;
    e.dirty = true;
    e.readyAt = -1;
    e.gather = null;
  };
  const forget = (e: Entry): void => {
    e.controller?.abort();
    entries.delete(key(e.tx, e.tz));
  };

  /** Ready to gather: its geometry has been in place for the settle steps. */
  const eligible = (e: Entry): boolean => {
    tileInputRect(config, e.tx, e.tz, rect);
    if (source.pending(rect.x0, rect.z0, rect.x1, rect.z1) || !centreReady(e.tx, e.tz)) {
      e.readyAt = -1;
      return false;
    }
    const steps = source.steps();
    if (e.readyAt < 0) e.readyAt = steps;
    return steps - e.readyAt >= tuning.settleSteps;
  };

  const startJob = (e: Entry, shapes: NavShapeSet): void => {
    e.controller?.abort();
    const controller = new AbortController();
    const request = ++seq;
    e.seq = request;
    e.controller = controller;
    post({ tx: e.tx, tz: e.tz, seq: request, shapes }, controller.signal).then(
      (result) => {
        if (disposed || entries.get(key(e.tx, e.tz)) !== e || e.seq !== result.seq) return;
        e.controller = null;
        if (e.dropping) return;
        e.result = result;
        e.unpacked = undefined;
        times.worker(result.ms);
      },
      (error: unknown) => {
        if (isAbort(error) || disposed) return;
        if (e.controller === controller) e.controller = null;
        failed++;
        deps.onError?.(
          `tile ${e.tx},${e.tz}: ${error instanceof Error ? error.message : String(error)}`,
        );
      },
    );
  };

  /** The nearest entry passing `pick`. */
  const nearest = (pick: (e: Entry) => boolean): Entry | null => {
    let best: Entry | null = null;
    for (const e of entries.values()) {
      if (pick(e) && (!best || e.distanceM < best.distanceM)) best = e;
    }
    return best;
  };

  return {
    ring(x, z) {
      const reach = tuning.buildRadiusM;
      const keep = reach + tuning.hysteresisM;
      for (const e of [...entries.values()]) {
        e.distanceM = distanceTo(e.tx, e.tz, x, z);
        if (e.distanceM > keep) {
          if (!e.placed) {
            forget(e);
            continue;
          }
          e.controller?.abort();
          e.controller = null;
          e.dropping = true;
          e.dirty = false;
          e.gather = null;
          e.result = null;
          continue;
        }
        if (e.dropping) {
          // Back within reach before it went: rebuild (it lost any job in flight).
          e.dropping = false;
          markDirty(e);
        }
        if (e.missing !== 0 && !e.dirty) {
          // Built while a neighbour had no ground: rebuild once that neighbour is wanted and has it.
          if ((e.missing & ~neighbours(e, false) & neighbours(e, true)) !== 0) markDirty(e);
        }
      }
      // One tile wider each way than the radius reaches: a tile whose edge lies exactly on it
      // counts (the distance test below decides).
      const t0x = tileIndex(config.originX, config.tileSizeM, x - reach) - 1;
      const t1x = tileIndex(config.originX, config.tileSizeM, x + reach) + 1;
      const t0z = tileIndex(config.originZ, config.tileSizeM, z - reach) - 1;
      const t1z = tileIndex(config.originZ, config.tileSizeM, z + reach) + 1;
      for (let tz = t0z; tz <= t1z; tz++) {
        for (let tx = t0x; tx <= t1x; tx++) {
          if (!source.inGrid(tx, tz) || entries.has(key(tx, tz))) continue;
          const d = distanceTo(tx, tz, x, z);
          if (d > reach) continue;
          entries.set(key(tx, tz), {
            tx,
            tz,
            distanceM: d,
            dropping: false,
            dirty: true,
            readyAt: -1,
            missing: 0,
            seq: 0,
            gather: null,
            controller: null,
            result: null,
            unpacked: undefined,
            placed: false,
          });
        }
      }
    },

    frame() {
      const start = now();
      // A step's measured end can lag by the clock's coarseness: aim that much short.
      const deadline = start + tuning.budgetMs - tuning.slackMs;
      let ran = false;
      const run = (kind: NavStepKind, step: () => void): boolean => {
        if (ran && now() + times.estimate(kind) > deadline) return false;
        const t0 = now();
        step();
        times.record(kind, now() - t0);
        ran = true;
        return true;
      };
      // Tiles that went past the hysteresis, one step each.
      for (let e = nearest((x) => x.dropping); e; e = nearest((x) => x.dropping)) {
        const gone = e;
        if (!run('remove', () => world.removeTile(gone.tx, gone.tz))) break;
        forget(gone);
      }
      // Built tiles in, nearest first: unpacked, then added (or swapped for the old one).
      for (let e = nearest((x) => x.result !== null); e; e = nearest((x) => x.result !== null)) {
        const next = e;
        const result = next.result;
        if (!result) break;
        if (next.unpacked === undefined) {
          const ok = run('unpack', () => {
            next.unpacked = result.tile ? unpackTile(result.tile) : null;
          });
          if (!ok) break;
        }
        const replacing = next.placed;
        const ok = run(replacing ? 'replace' : 'add', () => {
          // A swap is the old tile's removal, then the add, in one step (timed apart too).
          if (replacing) {
            const t0 = now();
            world.removeTile(next.tx, next.tz);
            times.record('remove', now() - t0);
          }
          world.setTile(next.tx, next.tz, next.unpacked ?? null);
        });
        if (!ok) break;
        next.placed = true;
        next.result = null;
        next.unpacked = undefined;
      }
      // Then the next tile's shapes, a slice at a time.
      let gathering = nearest((x) => x.gather !== null);
      if (!gathering) {
        const next = nearest((x) => x.dirty && !x.dropping && eligible(x));
        if (next) {
          run('start', () => {
            next.dirty = false;
            next.missing = neighbours(next, false);
            next.gather = deps.gather(next.tx, next.tz);
            gathering = next;
          });
        }
      }
      const job = gathering?.gather;
      if (gathering && job && (!ran || now() < deadline)) {
        const t0 = now();
        const shapes = job.step(deadline);
        times.record('gather', now() - t0);
        if (shapes) {
          gathering.gather = null;
          startJob(gathering, shapes);
        }
      }
      times.frame(now() - start);
    },

    invalidate(x0, z0, x1, z1) {
      for (const e of entries.values()) {
        tileInputRect(config, e.tx, e.tz, rect);
        if (e.dropping || rect.x1 < x0 || rect.x0 > x1 || rect.z1 < z0 || rect.z0 > z1) continue;
        markDirty(e);
      }
    },

    list() {
      const state = (e: Entry): string => {
        if (e.dropping) return 'dropping';
        if (e.gather) return 'gathering';
        if (e.controller) return 'building';
        if (e.result) return 'arrived';
        if (e.dirty) return e.placed ? 'stale' : 'waiting';
        return e.placed ? 'built' : 'idle';
      };
      return [...entries.values()]
        .sort((a, b) => a.distanceM - b.distanceM)
        .map((e) => ({ tx: e.tx, tz: e.tz, distanceM: Math.round(e.distanceM), state: state(e) }));
    },

    stats() {
      let built = 0;
      let empty = 0;
      let pending = 0;
      let inFlight = 0;
      for (const e of entries.values()) {
        if (e.controller) inFlight++;
        if (e.dropping) continue;
        if (!e.placed || e.dirty || e.controller || e.result) pending++;
        if (e.placed) {
          if (getTileAt(world.mesh, e.tx, e.tz, 0)) built++;
          else empty++;
        }
      }
      return { built, empty, pending, inFlight, failed, rebuilds, ...times.read() };
    },

    resetStats: () => times.reset(),

    dispose() {
      disposed = true;
      for (const e of [...entries.values()]) {
        if (e.placed) world.removeTile(e.tx, e.tz);
        forget(e);
      }
    },
  };
}
