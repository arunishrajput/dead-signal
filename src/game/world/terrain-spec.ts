import type { GroundMix, WorldLayout } from '@content/schemas/world.schema';
import { GROUND_MATERIALS } from '@content/schemas/world.schema';
import type { GroundWeights, TerrainSpec } from '@engine/procgen';

/**
 * The engine's terrain spec for a world layout (ARCHITECTURE §10.3). Plain data: the main thread
 * posts it to the chunk workers, so both sides build the same terrain. Ground weights follow
 * `GROUND_MATERIALS` order (the splat channels).
 */
export function terrainSpecOf(world: WorldLayout, seed: number = world.seed): TerrainSpec {
  const { terrain, biomes } = world;
  return {
    seed,
    halfExtentM: world.halfExtentM,
    datum: terrain.datum,
    bowl: terrain.bowl,
    hills: terrain.hills,
    mountains: terrain.mountains,
    detail: terrain.detail,
    warp: terrain.warp,
    calm: terrain.calm,
    embankment: terrain.embankment,
    ridges: world.ridges.map((r) => ({
      points: r.points,
      crestM: r.crestM,
      halfWidthM: r.halfWidthM,
    })),
    terraces: biomes.zones.flatMap((zone) =>
      zone.biome === 'terraces' && zone.stepM !== undefined
        ? [
            {
              center: zone.center,
              radiusM: zone.radiusM,
              blendM: zone.blendM,
              stepM: zone.stepM,
              riserFraction: zone.riserFraction,
            },
          ]
        : [],
    ),
    pads: world.pois.flatMap((poi) =>
      poi.pad
        ? [
            {
              center: poi.position,
              heightM: poi.pad.heightM ?? null,
              radiusM: poi.pad.radiusM,
              blendM: poi.pad.blendM,
              ground: groundWeights(poi.pad.ground),
            },
          ]
        : [],
    ),
    roads: world.roads.map((road) => ({
      points: road.points,
      widthM: road.widthM,
      shoulderM: road.shoulderM,
      gradeSmoothingM: road.gradeSmoothingM,
      maxGrade: road.maxGrade,
      ground: groundWeights(world.shoulderGround),
    })),
    channels: [
      {
        points: world.river.points,
        depthM: world.river.depthM,
        widthM: world.river.widthM,
        bankM: world.river.bankM,
        wallSlope: world.river.wallSlope,
        wallCurve: world.river.wallCurve,
        wallRoughnessM: world.river.wallRoughnessM,
        ground: groundWeights(world.bankGround),
      },
    ],
    ground: {
      default: groundWeights(biomes.ground[biomes.default]),
      zones: biomes.zones.map((zone) => ({
        center: zone.center,
        radiusM: zone.radiusM,
        blendM: zone.blendM,
        weights: groundWeights(biomes.ground[zone.biome]),
      })),
    },
  };
}

/** A ground mix as normalized splat weights in `GROUND_MATERIALS` order. */
export function groundWeights(mix: GroundMix): GroundWeights {
  const [a = 0, b = 0, c = 0, d = 0] = GROUND_MATERIALS.map((m) => mix[m] ?? 0);
  const sum = a + b + c + d;
  return sum > 0 ? [a / sum, b / sum, c / sum, d / sum] : [1, 0, 0, 0];
}
