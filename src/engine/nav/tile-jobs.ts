/**
 * What the navmesh worker does (ADR-0007), free of worker globals so tests run it in-process:
 * set up with the build settings, then per job turn one tile's collision shapes into a built,
 * packed navmesh tile (triangles → voxels → polygons → BV tree), transferring its buffers back.
 */
import { buildTile } from 'navcat';
import type { JobHandler } from '../streaming/worker-host';
import type { NavBuildConfig } from './config';
import { tileInputRect } from './config';
import type { NavShapeSet } from './shapes';
import { generateNavTile } from './tile-gen';
import type { PackedNavTile } from './tile-pack';
import { packedBuffers, packTile } from './tile-pack';
import { solidsOf, triangulateShapes } from './triangulate';

export type NavJobInit = {
  readonly config: NavBuildConfig;
  /** Sides of the prisms standing in for capsules, cylinders and balls. */
  readonly prismSides: number;
};

export type NavTileJob = {
  readonly tx: number;
  readonly tz: number;
  /** Which request this answers (a newer request for the same tile supersedes it). */
  readonly seq: number;
  readonly shapes: NavShapeSet;
};

export type NavTileResult = {
  readonly tx: number;
  readonly tz: number;
  readonly seq: number;
  /** Null when nothing under the tile is walkable. */
  readonly tile: PackedNavTile | null;
  readonly triangles: number;
  readonly polys: number;
  /** Time in the worker, ms. */
  readonly ms: number;
};

export function navTileJobs(
  now: () => number = () => performance.now(),
): JobHandler<NavJobInit, NavTileJob, NavTileResult> {
  let init: NavJobInit | null = null;
  return {
    init(payload) {
      init = payload;
    },
    run(job) {
      if (!init) throw new Error('[nav] tile job before init');
      const t0 = now();
      const { config, prismSides } = init;
      const triangles = triangulateShapes(
        job.shapes,
        tileInputRect(config, job.tx, job.tz),
        prismSides,
      );
      const params = generateNavTile(
        { triangles, solids: solidsOf(job.shapes) },
        job.tx,
        job.tz,
        config,
      );
      const tile = params ? packTile(buildTile(params)) : null;
      const result: NavTileResult = {
        tx: job.tx,
        tz: job.tz,
        seq: job.seq,
        tile,
        triangles: triangles.indices.length / 3,
        polys: params?.polys.length ?? 0,
        ms: now() - t0,
      };
      return { result, transfer: tile ? packedBuffers(tile) : [] };
    },
  };
}
