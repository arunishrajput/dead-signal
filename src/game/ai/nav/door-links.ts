import type { NavTuning } from '@content/tuning/nav';
import type { NavTileRect } from '@engine/nav/config';
import { tileIndex } from '@engine/nav/config';
import type { NavWorld } from '@engine/nav/nav-world';
import type { ShapeSetBuilder } from '@engine/nav/shapes';
import type { DoorInfo } from '@game/world/door-system';
import type { NavBuildings } from './level-nav';
import type { NavGrid } from './nav-config';

/** One door as the navmesh sees it: its link's ends and its closed leaf's box. */
type NavDoor = {
  readonly id: string;
  /** The link's nominal ends, `reachM` outside and inside (their tiles must be built). */
  readonly start: { x: number; y: number; z: number };
  readonly end: { x: number; y: number; z: number };
  /** The doorway's outward normal in plan (unit). */
  readonly nx: number;
  readonly nz: number;
  /** The closed leaf: centre, half extents (width, height, thickness), yaw. */
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
  readonly hw: number;
  readonly hh: number;
  readonly yawRad: number;
  /** Its POI's colliders are in place (the door has its body). */
  active: boolean;
};

export type NavDoorLinks = {
  /** Follows the doors: links added where both ends' tiles are built and the door isn't locked. */
  update(): void;
  /** The doors' closed leaves standing in the rect, as boxes: the link is the only way through. */
  blocks(rect: NavTileRect, out: ShapeSetBuilder): void;
  /** The doors changed (a POI built, its colliders came or went): re-read them. */
  refresh(): void;
  /** Doors known, and links in the navmesh now. */
  readonly doors: number;
  dispose(): void;
};

/**
 * Off-mesh links for doors (P13.1, ARCHITECTURE §15): one bidirectional link per door through its
 * doorway, from the mesh `reachM` (or the first mesh up to `maxReachM`) outside to the same inside
 * along its outward normal, id = the door's
 * EntityId. In the mesh a door's leaf is always shut (a box across the doorway), so a path goes
 * through a doorway only by its link; the corner carries the id and the AI opens the door. A
 * link exists while its POI's colliders are in place, both ends' tiles are built and the door
 * isn't locked (`doorLinks()` is live: a lock or unlock shows at the next update).
 */
export function createDoorLinks(deps: {
  readonly world: NavWorld;
  readonly grid: NavGrid;
  readonly tuning: NavTuning['doors'];
  readonly buildings: () => NavBuildings | null;
}): NavDoorLinks {
  const { world, grid, tuning } = deps;
  const doors = new Map<string, NavDoor>();
  let known = -1;
  let stale = true;

  const fromInfo = (d: DoorInfo): NavDoor => {
    const len = Math.hypot(d.outward[0], d.outward[2]) || 1;
    const ox = (d.outward[0] / len) * tuning.reachM;
    const oz = (d.outward[2] / len) * tuning.reachM;
    const [x, y, z] = d.center;
    return {
      id: d.id,
      start: { x: x + ox, y, z: z + oz },
      end: { x: x - ox, y, z: z - oz },
      nx: d.outward[0] / len,
      nz: d.outward[2] / len,
      cx: x,
      cy: y + d.height / 2,
      cz: z,
      hw: d.width / 2,
      hh: d.height / 2,
      yawRad: (d.yawDeg * Math.PI) / 180,
      active: d.body === 'active',
    };
  };

  const read = (b: NavBuildings): void => {
    const seen = new Set<string>();
    for (const info of b.doors()) {
      seen.add(info.id);
      doors.set(info.id, fromInfo(info));
    }
    for (const id of doors.keys()) if (!seen.has(id)) doors.delete(id);
    stale = false;
  };

  const probe = { x: 0, y: 0, z: 0 };
  /**
   * The first mesh point on one side of the doorway (`side` +1 outside, −1 inside), walking out
   * from `reachM` to `maxReachM`: a room's floor right behind its door can be furniture or eroded
   * away. None within the cap (the dhaba's PCO booth): no link, the agent can't stand in there.
   */
  const endOn = (d: NavDoor, side: number): { x: number; y: number; z: number } | null => {
    for (let m = tuning.reachM; m <= tuning.maxReachM + 1e-6; m += tuning.probeStepM) {
      const at = { x: d.cx + side * d.nx * m, y: d.cy - d.hh, z: d.cz + side * d.nz * m };
      if (!world.closest(at, probe, tuning.radiusM)) continue;
      // On this side of the leaf, past half the reach (not through the doorway).
      const along = (probe.x - d.cx) * side * d.nx + (probe.z - d.cz) * side * d.nz;
      if (along >= tuning.reachM / 2) return { x: probe.x, y: probe.y, z: probe.z };
    }
    return null;
  };
  /** The mesh's version when a door's ends were last looked for and not found. */
  const missed = new Map<string, number>();
  /** The mesh's version when a door's link went in. */
  const added = new Map<string, number>();
  const addLink = (d: NavDoor): void => {
    if (missed.get(d.id) === world.version) return;
    const start = endOn(d, 1);
    const end = endOn(d, -1);
    if (!start || !end) {
      missed.set(d.id, world.version);
      return;
    }
    missed.delete(d.id);
    world.addLink(d.id, { start, end, radiusM: tuning.radiusM });
    added.set(d.id, world.version);
  };

  const tileBuilt = (p: { x: number; z: number }): boolean =>
    world.hasTile(
      tileIndex(grid.originX, grid.tileSizeM, p.x),
      tileIndex(grid.originZ, grid.tileSizeM, p.z),
    );

  return {
    update() {
      const b = deps.buildings();
      if (!b) {
        for (const id of doors.keys()) world.removeLink(id);
        doors.clear();
        known = -1;
        return;
      }
      const links = b.doorLinks();
      if (stale || links.length !== known) {
        read(b);
        known = links.length;
      }
      for (const link of links) {
        const door = doors.get(link.id);
        const wanted =
          !!door && door.active && !link.locked && tileBuilt(door.start) && tileBuilt(door.end);
        let has = world.hasLink(link.id);
        // A rebuilt tile moved the floor under an end: look for the ends again.
        if (
          has &&
          wanted &&
          added.get(link.id) !== world.version &&
          !world.linkConnected(link.id)
        ) {
          world.removeLink(link.id);
          has = false;
        }
        if (wanted && !has && door) addLink(door);
        else if (!wanted && has) world.removeLink(link.id);
      }
    },
    blocks(rect, out) {
      const b = deps.buildings();
      if (b && stale) read(b);
      for (const d of doors.values()) {
        if (!d.active) continue;
        const reach = d.hw + tuning.thicknessM;
        if (d.cx + reach < rect.x0 || d.cx - reach > rect.x1) continue;
        if (d.cz + reach < rect.z0 || d.cz - reach > rect.z1) continue;
        out.box(
          d.cx,
          d.cy,
          d.cz,
          d.hw,
          d.hh,
          tuning.thicknessM / 2,
          0,
          Math.sin(d.yawRad / 2),
          0,
          Math.cos(d.yawRad / 2),
        );
      }
    },
    refresh() {
      stale = true;
    },
    get doors() {
      return doors.size;
    },
    dispose() {
      for (const id of doors.keys()) world.removeLink(id);
      doors.clear();
      missed.clear();
      added.clear();
    },
  };
}
