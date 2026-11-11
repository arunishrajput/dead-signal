import { NAV_TUNING } from '@content/tuning/nav';
import { tileInputRect } from '@engine/nav/config';
import { createNavWorld } from '@engine/nav/nav-world';
import { createShapeSetBuilder } from '@engine/nav/shapes';
import { generateNavTile } from '@engine/nav/tile-gen';
import { solidsOf, triangulateShapes } from '@engine/nav/triangulate';
import type { DoorInfo, DoorLink } from '@game/world/door-system';
import { describe, expect, it } from 'vitest';
import { createDoorLinks } from './door-links';
import type { NavBuildings } from './level-nav';
import { gridOfLevel, navBuildConfig, navWorldOptions } from './nav-config';

const GRID = gridOfLevel(NAV_TUNING);
const CONFIG = navBuildConfig(NAV_TUNING, GRID);
const ID = 'poi:test/door:front';

/** A door in a wall along x at z = 32 (tile 16, 16): 1 m wide from x = 30, facing +z. */
function door(body: DoorInfo['body']): DoorInfo {
  return {
    id: ID,
    poi: 'poi:test',
    state: 'closed',
    angleDeg: 0,
    side: 1,
    blocked: false,
    body,
    interior: false,
    hinge: [30, 0, 32],
    yawDeg: 0,
    width: 1,
    height: 2.1,
    outward: [0, 0, 1],
    center: [30.5, 0, 32],
  };
}

function setup() {
  const world = createNavWorld(navWorldOptions(NAV_TUNING, GRID));
  const link: DoorLink & { locked: boolean } = {
    id: ID,
    position: [30.5, 0, 32],
    open: false,
    locked: false,
  };
  let info = door('active');
  const buildings: NavBuildings = {
    pending: () => false,
    doorLinks: () => [link],
    doors: () => [info],
  };
  const links = createDoorLinks({
    world,
    grid: GRID,
    tuning: NAV_TUNING.doors,
    buildings: () => buildings,
  });
  /** Builds tile (16, 16): ground, a wall across it with a 1.2 m doorway, the doors' leaves. */
  const build = (): void => {
    const b = createShapeSetBuilder();
    b.box(32, -0.5, 32, 34, 0.5, 34, 0, 0, 0, 1);
    // Wall halves either side of x 29.9–31.1, 3 m tall, 0.2 m thick.
    b.box(14.95, 1.5, 32, 16.95, 1.5, 0.1, 0, 0, 0, 1);
    b.box(48.55, 1.5, 32, 17.45, 1.5, 0.1, 0, 0, 0, 1);
    const rect = tileInputRect(CONFIG, 16, 16);
    links.blocks(rect, b);
    const set = b.take();
    world.setTile(
      16,
      16,
      generateNavTile(
        { triangles: triangulateShapes(set, rect, 8), solids: solidsOf(set) },
        16,
        16,
        CONFIG,
      ),
    );
  };
  return {
    world,
    links,
    link,
    build,
    setBody(body: DoorInfo['body']) {
      info = door(body);
      links.refresh();
    },
  };
}

const from = { x: 30.5, y: 0, z: 20 };
const to = { x: 30.5, y: 0, z: 45 };

describe('createDoorLinks', () => {
  it('shuts the doorway in the mesh and routes through the door’s link, its corner marked', () => {
    const t = setup();
    t.build();
    // Before the link, the wall (and the shut leaf in its doorway) has no way through.
    expect(t.world.path(from, to)?.partial).toBe(true);
    t.links.update();
    expect(t.world.hasLink(ID)).toBe(true);
    expect(t.world.linkConnected(ID)).toBe(true);
    const path = t.world.path(from, to);
    expect(path?.partial).toBe(false);
    const corner = path?.points.find((p) => p.link === ID);
    expect(corner).toBeDefined();
    // The link starts on the mesh just outside the doorway on the side the path comes from (−z):
    // past the wall's face plus the agent's radius, within the reach probed.
    expect(corner?.z ?? 0).toBeLessThan(32 - NAV_TUNING.doors.reachM / 2);
    expect(corner?.z ?? 0).toBeGreaterThan(32 - NAV_TUNING.doors.maxReachM);
    expect(corner?.x ?? 0).toBeCloseTo(30.5, 0);
    expect(t.links.doors).toBe(1);
  });

  it('drops the link of a locked door and puts it back once unlocked', () => {
    const t = setup();
    t.build();
    t.links.update();
    t.link.locked = true;
    t.links.update();
    expect(t.world.hasLink(ID)).toBe(false);
    expect(t.world.path(from, to)?.partial).toBe(true);
    t.link.locked = false;
    t.links.update();
    expect(t.world.path(from, to)?.partial).toBe(false);
  });

  it('has no link or leaf while its POI is parked, nor without its tiles', () => {
    const t = setup();
    t.links.update();
    // No tile yet: no link.
    expect(t.world.hasLink(ID)).toBe(false);
    t.build();
    t.setBody('parked');
    t.links.update();
    expect(t.world.hasLink(ID)).toBe(false);
    // Parked, its leaf isn't in the mesh either: the doorway is open (1.2 m: 0.5 m clear).
    const b = createShapeSetBuilder();
    t.links.blocks(tileInputRect(CONFIG, 16, 16), b);
    expect(b.count).toBe(0);
    t.setBody('active');
    t.links.update();
    expect(t.world.hasLink(ID)).toBe(true);
    t.world.removeTile(16, 16);
    t.links.update();
    expect(t.world.hasLink(ID)).toBe(false);
    t.links.dispose();
  });
});
