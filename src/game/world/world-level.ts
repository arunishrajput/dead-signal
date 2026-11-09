import type { PoiPrefab } from '@content/pois';
import { POI_PREFABS } from '@content/pois';
import type { LevelDef, Vec3Tuple } from '@content/schemas/level.schema';
import type { WorldLayout } from '@content/schemas/world.schema';
import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { SCATTER_RULES } from '@content/world/worlds';
import type { ScatterSpec, Terrain, TerrainGrid, TerrainSpec } from '@engine/procgen';
import { createTerrain } from '@engine/procgen';
import { scatterSpecOf } from './scatter-spec';
import { terrainSpecOf } from './terrain-spec';

/** An open world ready to stream: its layout, the terrain and scatter specs and the grid the
 * workers get, and the main thread's own copy of the terrain (spawn heights, queries). */
export type OpenWorld = {
  readonly layout: WorldLayout;
  readonly spec: TerrainSpec;
  /** What grows and lies where (null: the world has no scatter rules). */
  readonly scatter: ScatterSpec | null;
  readonly grid: TerrainGrid;
  readonly terrain: Terrain;
};

export function createOpenWorld(layout: WorldLayout, seed?: number): OpenWorld {
  const spec = terrainSpecOf(layout, seed);
  const rules = SCATTER_RULES[layout.id];
  return {
    layout,
    spec,
    scatter: rules ? scatterSpecOf(layout, rules, seed) : null,
    grid: {
      halfExtentM: layout.halfExtentM,
      chunkSizeM: layout.chunkSizeM,
      lod0Cells: TERRAIN_TUNING.lod0Cells,
      skirtDepthM: TERRAIN_TUNING.skirtDepthM,
    },
    terrain: createTerrain(spec),
  };
}

/** A POI's marker name: its id without the `poi:` prefix (`poi:dhaba` → `dhaba`). */
export function markerName(poiId: string): string {
  return poiId.startsWith('poi:') ? poiId.slice(4) : poiId;
}

/**
 * The open-world level with a marker on the terrain for every POI (feet positions, named by
 * `markerName`) and the spawn at the layout's spawn POI.
 */
export function placeOnTerrain(level: LevelDef, world: OpenWorld): LevelDef {
  const markers: Record<string, Vec3Tuple> = {};
  const prefabs: Readonly<Record<string, PoiPrefab | undefined>> = POI_PREFABS;
  for (const poi of world.layout.pois) {
    // A POI whose prefab stands on its centre (a shrine) names where to approach it from.
    const approach = prefabs[poi.id]?.markers.approach?.position;
    const yaw = (poi.yawDeg * Math.PI) / 180;
    const [ax, az] = approach ? [approach[0], approach[2]] : [0, 0];
    const x = poi.position[0] + ax * Math.cos(yaw) + az * Math.sin(yaw);
    const z = poi.position[1] - ax * Math.sin(yaw) + az * Math.cos(yaw);
    markers[markerName(poi.id)] = [x, world.terrain.height(x, z), z];
  }
  const spawn = markers[markerName(world.layout.spawn.poi)];
  if (!spawn) throw new Error(`[world] spawn POI ${world.layout.spawn.poi} has no marker`);
  markers.spawn = spawn;
  return {
    ...level,
    spawn: { position: spawn, yawDeg: world.layout.spawn.yawDeg },
    markers,
  };
}
