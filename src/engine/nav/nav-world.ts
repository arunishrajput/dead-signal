/**
 * The live navmesh (ADR-0007): a navcat `NavMesh` on the tile grid, tiles added and removed as
 * the world streams, off-mesh links by id (doors), and the {@link NavQuery} the AI calls. Runs on
 * the main thread; tiles arrive from the navmesh worker as plain data.
 */
import type { NavMesh, NavMeshTile, NavMeshTileParams, Vec3 } from 'navcat';
import {
  addOffMeshConnection,
  addTile,
  buildTile,
  createFindNearestPolyResult,
  createNavMesh,
  DEFAULT_QUERY_FILTER,
  FindPathResultFlags,
  findNearestPoly,
  findPath,
  findRandomPointAroundCircle,
  getNodeByRef,
  isOffMeshConnectionConnected,
  NodeType,
  OffMeshConnectionDirection,
  raycast,
  removeOffMeshConnection,
  removeTile,
} from 'navcat';
import type { NavPathResult, NavQuery, NavVec3, NavWaypoint } from './nav-query';

export type NavWorldOptions = {
  readonly originX: number;
  readonly originZ: number;
  readonly tileSizeM: number;
  /** Queries look this far across for the mesh by default, and this far up and down. */
  readonly searchM: number;
  readonly searchHeightM: number;
  /** A path's corners are capped at this by default. */
  readonly maxPathPoints: number;
};

/** A bidirectional off-mesh link (a doorway): its ends and how far from them a polygon may be. */
export type NavLinkParams = {
  readonly start: NavVec3;
  readonly end: NavVec3;
  readonly radiusM: number;
};

export type NavWorld = NavQuery & {
  /** The navcat mesh, read-only (debug drawing). */
  readonly mesh: NavMesh;
  /**
   * Puts a tile in (replacing one at its place): generated params (the BV tree is built here) or
   * a tile already built with navcat's `buildTile`. `null` marks the place built but empty.
   */
  setTile(tx: number, tz: number, tile: NavMeshTileParams | NavMeshTile | null): void;
  removeTile(tx: number, tz: number): boolean;
  /** Built here, empty or not. */
  hasTile(tx: number, tz: number): boolean;
  /** Places built (including empty ones). */
  readonly tiles: number;
  addLink(id: string, link: NavLinkParams): void;
  removeLink(id: string): boolean;
  hasLink(id: string): boolean;
  /** True when both of the link's ends found a polygon. */
  linkConnected(id: string): boolean;
  linkStats(): { readonly connected: number; readonly total: number };
  /** Every tile and link out; the version bumps. */
  clear(): void;
};

const key = (tx: number, tz: number): number => tz * 65_536 + tx;

/** A tile from the worker is either params or params with a BV tree (navcat's `buildTile`). */
function isBuilt(tile: NavMeshTileParams | NavMeshTile): tile is NavMeshTile {
  return 'bvTree' in tile;
}

export function createNavWorld(options: NavWorldOptions): NavWorld {
  const mesh = createNavMesh();
  mesh.origin = [options.originX, 0, options.originZ];
  mesh.tileWidth = options.tileSizeM;
  mesh.tileHeight = options.tileSizeM;
  /** Built places by key (tz × 2¹⁶ + tx), empty ones included. */
  const placed = new Map<number, readonly [number, number]>();
  const links = new Map<string, number>();
  const linkIds = new Map<number, string>();
  let version = 0;

  const nearest = createFindNearestPolyResult();
  const nearestB = createFindNearestPolyResult();
  const half: Vec3 = [options.searchM, options.searchHeightM, options.searchM];
  const a: Vec3 = [0, 0, 0];
  const b: Vec3 = [0, 0, 0];
  const set = (out: Vec3, p: NavVec3): Vec3 => {
    out[0] = p.x;
    out[1] = p.y;
    out[2] = p.z;
    return out;
  };
  const halfFor = (searchM: number | undefined): Vec3 => {
    half[0] = searchM ?? options.searchM;
    half[2] = half[0];
    return half;
  };
  const tileOf = (v: number, origin: number): number =>
    Math.floor((v - origin) / options.tileSizeM);

  const remove = (tx: number, tz: number): boolean => {
    if (!placed.delete(key(tx, tz))) return false;
    removeTile(mesh, tx, tz, 0);
    version++;
    return true;
  };

  return {
    mesh,
    setTile(tx, tz, tile) {
      if (tile) addTile(mesh, isBuilt(tile) ? tile : buildTile(tile));
      else removeTile(mesh, tx, tz, 0);
      placed.set(key(tx, tz), [tx, tz]);
      version++;
    },
    removeTile: remove,
    hasTile: (tx, tz) => placed.has(key(tx, tz)),
    get tiles() {
      return placed.size;
    },
    addLink(id, link) {
      const previous = links.get(id);
      if (previous !== undefined) {
        removeOffMeshConnection(mesh, previous);
        linkIds.delete(previous);
      }
      const connection = addOffMeshConnection(mesh, {
        start: [link.start.x, link.start.y, link.start.z],
        end: [link.end.x, link.end.y, link.end.z],
        radius: link.radiusM,
        direction: OffMeshConnectionDirection.BIDIRECTIONAL,
        flags: 1,
        area: 0,
      });
      links.set(id, connection);
      linkIds.set(connection, id);
      version++;
    },
    removeLink(id) {
      const connection = links.get(id);
      if (connection === undefined) return false;
      removeOffMeshConnection(mesh, connection);
      links.delete(id);
      linkIds.delete(connection);
      version++;
      return true;
    },
    hasLink: (id) => links.has(id),
    linkConnected(id) {
      const connection = links.get(id);
      return connection !== undefined && isOffMeshConnectionConnected(mesh, connection);
    },
    linkStats() {
      let connected = 0;
      for (const connection of links.values()) {
        if (isOffMeshConnectionConnected(mesh, connection)) connected++;
      }
      return { connected, total: links.size };
    },
    clear() {
      for (const connection of links.values()) removeOffMeshConnection(mesh, connection);
      links.clear();
      linkIds.clear();
      for (const [tx, tz] of [...placed.values()]) remove(tx, tz);
      version++;
    },

    covers: (x, z) => placed.has(key(tileOf(x, options.originX), tileOf(z, options.originZ))),
    closest(p, out, searchM) {
      const r = findNearestPoly(nearest, mesh, set(a, p), halfFor(searchM), DEFAULT_QUERY_FILTER);
      if (!r.success) return false;
      // navcat picks polygons by bounding box: the nearest point on one can lie further out.
      if (Math.hypot(r.position[0] - p.x, r.position[2] - p.z) > (half[0] ?? 0)) return false;
      out.x = r.position[0];
      out.y = r.position[1];
      out.z = r.position[2];
      return true;
    },
    path(from, to, maxPoints = options.maxPathPoints): NavPathResult | null {
      const r = findPath(mesh, set(a, from), set(b, to), halfFor(undefined), DEFAULT_QUERY_FILTER);
      if (!r.success || r.startNodeRef === null || r.endNodeRef === null) return null;
      const points: NavWaypoint[] = [];
      const count = Math.min(r.path.length, Math.max(1, maxPoints));
      for (let i = 0; i < count; i++) {
        const point = r.path[i];
        if (!point) continue;
        let link: string | null = null;
        if (point.type === NodeType.OFFMESH && point.nodeRef !== null) {
          link = linkIds.get(getNodeByRef(mesh, point.nodeRef).offMeshConnectionId) ?? null;
        }
        points.push({ x: point.position[0], y: point.position[1], z: point.position[2], link });
      }
      const partial = (r.flags & FindPathResultFlags.PARTIAL_PATH) !== 0 || count < r.path.length;
      return { points, partial };
    },
    randomAround(center, radiusM, rand, out) {
      const start = findNearestPoly(
        nearest,
        mesh,
        set(a, center),
        halfFor(undefined),
        DEFAULT_QUERY_FILTER,
      );
      if (!start.success) return false;
      const r = findRandomPointAroundCircle(
        mesh,
        start.nodeRef,
        start.position,
        radiusM,
        DEFAULT_QUERY_FILTER,
        rand,
      );
      if (!r.success) return false;
      out.x = r.position[0];
      out.y = r.position[1];
      out.z = r.position[2];
      return true;
    },
    walkable(pa, pb) {
      const start = findNearestPoly(
        nearest,
        mesh,
        set(a, pa),
        halfFor(undefined),
        DEFAULT_QUERY_FILTER,
      );
      if (!start.success) return false;
      const end = findNearestPoly(
        nearestB,
        mesh,
        set(b, pb),
        halfFor(undefined),
        DEFAULT_QUERY_FILTER,
      );
      if (!end.success) return false;
      // navcat's raycast is 2D: it reaches the end (t = MAX_VALUE) with no wall in between.
      const hit = raycast(mesh, start.nodeRef, start.position, end.position, DEFAULT_QUERY_FILTER);
      return hit.t === Number.MAX_VALUE;
    },
    get version() {
      return version;
    },
  };
}
