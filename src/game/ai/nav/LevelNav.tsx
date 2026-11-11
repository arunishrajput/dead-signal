import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerDebugFolder } from '@engine/debug/panel';
import { createNavWorkers } from '@engine/nav/nav-workers';
import { shapeBuffers } from '@engine/nav/shapes';
import type { QualityStore } from '@engine/render/quality';
import type { PlayerPose } from '@game/player/pose';
import type { ChunkHub } from '@game/world/chunk-hub';
import type { GroundGate } from '@game/world/ground-gate';
import { useRapier } from '@react-three/rapier';
import type { ReactElement } from 'react';
import { useEffect, useRef, useState } from 'react';
import { createDoorLinks } from './door-links';
import { createColliderGatherer } from './gather';
import type { LevelNav as LevelNavState } from './level-nav';
import type { NavDebugPath } from './NavDebug';
import { NavDebug } from './NavDebug';
import type { NavTiles } from './nav-tiles';
import { createNavTiles } from './nav-tiles';
import type { NavScatter } from './scatter-obstacles';
import { createNavScatter, navScatterShapes } from './scatter-obstacles';

const navLog = log.logger('nav');

type LevelNavProps = {
  readonly nav: LevelNavState;
  /** The player's feet: tiles stream round them. */
  readonly pose: PlayerPose;
  /** Where the open world's terrain reports which chunks have their heightfield collider. */
  readonly ground: GroundGate;
  /** The open world's chunk announcements (scatter obstacles); null in test levels. */
  readonly hub: ChunkHub | null;
  /** Chunks per side of the open world's grid; null in test levels (no edge). */
  readonly gridSide: number | null;
  /** The tier's vegetation density decides which scattered trees stand. */
  readonly quality: QualityStore;
};

/**
 * Streams the level's navmesh tiles (P13.1, ARCHITECTURE §15) round the player: the worker, the
 * `nav.tiles` systems (ring at `ringHz`, work every frame in `streaming`, within `budgetMs`), the
 * physics step counter the tiles' settling waits on, the door links, and the debug hooks:
 * Tiles stream only while something wants them (`nav.demand`: the creatures while any is in the
 * world, the debug view, `__DS__.nav.want(true)`); with no demand these systems do nothing.
 * `__DS__.nav` (`show(on)`, `path(from, to)`, `stats()`, `ready(x, z)`, `want(on)`, `tiles()`), `state().nav`
 * and the Nav panel folder's mesh toggle (the draw is mounted only while shown). Mount inside
 * `<Physics>`. Unmounting terminates the worker and takes every tile and link out.
 */
export function LevelNav(props: LevelNavProps): ReactElement | null {
  const { nav, pose, ground, hub, gridSide, quality } = props;
  const scheduler = useScheduler();
  const { world: physics, rapier } = useRapier();
  const [shown, setShown] = useState(false);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const [debugPath] = useState((): NavDebugPath => ({ points: null, version: 0 }));
  // The debug view wants tiles to draw.
  useEffect(() => {
    nav.demand.set('view', shown);
    return () => nav.demand.set('view', false);
  }, [nav, shown]);

  useEffect(() => {
    const removers = [
      registerDebugFolder('Nav', {
        mesh: { kind: 'toggle', get: () => shownRef.current, set: setShown },
      }),
    ];
    return () => {
      for (const remove of removers) remove();
    };
  }, []);

  useEffect(() => {
    const { tuning, config, world } = nav;
    const workers = createNavWorkers({ config, prismSides: tuning.prismSides });
    let steps = 0;
    const scatter: NavScatter | null = hub
      ? createNavScatter({
          hub,
          chunkSizeM: config.tileSizeM,
          shapes: navScatterShapes(),
          tuning: tuning.scatter,
          density: () => quality.getState().settings.vegetation.density,
        })
      : null;
    const doors = createDoorLinks({
      world,
      grid: nav.grid,
      tuning: tuning.doors,
      buildings: () => nav.buildings(),
    });
    const gather = createColliderGatherer({
      world: physics,
      rapier,
      config,
      stream: tuning.stream,
      extras: (rect, out) => {
        scatter?.gather(rect, out);
        doors.blocks(rect, out);
      },
      onSkip: (kind) => navLog.warn(`a collider the navmesh can't read: ${kind}`),
    });
    const tiles: NavTiles = createNavTiles({
      world,
      config,
      tuning: tuning.stream,
      source: {
        groundReady: (x, z) => ground.ready(x, z),
        pending: (x0, z0, x1, z1) => nav.buildings()?.pending(x0, z0, x1, z1) ?? false,
        steps: () => steps,
        inGrid: (tx, tz) =>
          gridSide === null || (tx >= 0 && tz >= 0 && tx < gridSide && tz < gridSide),
      },
      gather,
      post: (job, signal) => workers.run(job, { signal, transfer: shapeBuffers(job.shapes) }),
      onError: (message) => navLog.warn(message),
    });
    // A POI's colliders came or went: its doors' bodies did too, and its tiles need rebuilding.
    nav.setInvalidate((x0, z0, x1, z1) => {
      doors.refresh();
      tiles.invalidate(x0, z0, x1, z1);
    });
    const removers = [
      scheduler.register({
        // Counts physics steps (after `physics.step`): a tile waits for its colliders to settle.
        id: 'nav.steps',
        phase: 'fixed',
        order: 100,
        enabled: true,
        update: () => {
          steps++;
        },
      }),
      scheduler.register({
        id: 'nav.ring',
        phase: 'streaming',
        tickHz: tuning.stream.ringHz,
        enabled: true,
        init: () => {
          if (nav.demand.active) tiles.ring(pose.x, pose.z);
        },
        update: () => {
          if (nav.demand.active) tiles.ring(pose.x, pose.z);
        },
      }),
      scheduler.register({
        id: 'nav.doors',
        phase: 'streaming',
        tickHz: tuning.doors.hz,
        enabled: true,
        update: () => {
          if (nav.demand.active) doors.update();
        },
      }),
      scheduler.register({
        id: 'nav.tiles',
        phase: 'streaming',
        order: 1,
        enabled: true,
        update: () => {
          if (nav.demand.active) tiles.frame();
        },
      }),
      exposeDebug('nav', {
        /** Shows the mesh (and the last debug path) round the player; returns whether it shows. */
        show: (on?: boolean) => {
          if (on !== undefined) setShown(on);
          return on ?? shownRef.current;
        },
        stats: () => ({ ...tiles.stats(), version: world.version, links: world.linkStats() }),
        resetStats: () => tiles.resetStats(),
        ready: (x: number, z: number) => world.covers(x, z),
        /** Tests and tools: want the tiles (they stream only while something does). */
        want: (on: boolean) => nav.demand.set('debug', on),
        /** The nearest mesh point within `searchM` across (default: the tuning's), or null. */
        closest: (p: readonly number[], searchM?: number) => {
          const out = { x: 0, y: 0, z: 0 };
          const at = { x: p[0] ?? 0, y: p[1] ?? 0, z: p[2] ?? 0 };
          return world.closest(at, out, searchM) ? [out.x, out.y, out.z] : null;
        },
        /** A path between two points (arrays x, y, z); drawn while the mesh shows. */
        path: (from: readonly number[], to: readonly number[]) => {
          const result = world.path(
            { x: from[0] ?? 0, y: from[1] ?? 0, z: from[2] ?? 0 },
            { x: to[0] ?? 0, y: to[1] ?? 0, z: to[2] ?? 0 },
          );
          debugPath.points = result?.points ?? null;
          debugPath.version++;
          return result;
        },
        tiles: () => tiles.list(),
        scatterChunks: () => scatter?.chunks ?? 0,
        doors: () => doors.doors,
      }),
      exposeDebugState('nav', () => {
        const s = tiles.stats();
        return {
          tiles: s.built,
          empty: s.empty,
          pending: s.pending,
          failed: s.failed,
          version: world.version,
          frameMaxMs: s.frameMaxMs,
        };
      }),
    ];
    return () => {
      for (const remove of removers) remove();
      nav.setInvalidate(null);
      doors.dispose();
      tiles.dispose();
      workers.dispose();
      scatter?.dispose();
      world.clear();
    };
  }, [nav, pose, ground, hub, gridSide, quality, scheduler, physics, rapier, debugPath]);

  return shown ? (
    <NavDebug world={nav.world} pose={pose} tuning={nav.tuning.debug} path={debugPath} />
  ) : null;
}
