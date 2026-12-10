import type { LevelDef, Vec3Tuple } from '@content/schemas/level.schema';
import type { PoolDef } from '@content/schemas/pool.schema';
import { LIGHTS_TUNING } from '@content/tuning/lights';
import { NAV_TUNING } from '@content/tuning/nav';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug } from '@engine/debug/ds';
import { ColliderDebug } from '@engine/physics/ColliderDebug';
import { PhysicsStepper } from '@engine/physics/PhysicsStepper';
import { chunksPerSide } from '@engine/procgen';
import { createLightManager } from '@engine/render/light-manager';
import type { Volumetrics } from '@engine/render/post/volumetric';
import type { QualityStore } from '@engine/render/quality';
import { createShelters } from '@engine/render/shelters';
import { LevelNav } from '@game/ai/nav/LevelNav';
import { createLevelNav } from '@game/ai/nav/level-nav';
import { gridOfLevel, gridOfWorld } from '@game/ai/nav/nav-config';
import { AmbientParticles } from '@game/atmosphere/AmbientParticles';
import { createAmbientVolumes } from '@game/atmosphere/ambient-volumes';
import type { Lightning } from '@game/atmosphere/lightning';
import type { OtherWorld } from '@game/atmosphere/other-world';
import type { GameTime } from '@game/atmosphere/time';
import { WeatherRain } from '@game/atmosphere/WeatherRain';
import { WorldAtmosphere } from '@game/atmosphere/WorldAtmosphere';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';
import type { InventoryService } from '@game/items/inventory-service';
import type { HideSpots } from '@game/player/hiding';
import type { PlayerPose } from '@game/player/pose';
import { LAMP_VOLUME, registerVolumetricMedium } from '@game/render/post';
import type { WorldDeltasStore } from '@game/stores/world-deltas.store';
import { createChunkHub } from '@game/world/chunk-hub';
import type { DoorRegistry } from '@game/world/door-system';
import type { GroundGate } from '@game/world/ground-gate';
import type { SurfaceMap } from '@game/world/surface-map';
import { WorldBounds } from '@game/world/WorldBounds';
import { WorldBuildings } from '@game/world/WorldBuildings';
import { WorldGrass } from '@game/world/WorldGrass';
import { WorldLights } from '@game/world/WorldLights';
import { WorldMast } from '@game/world/WorldMast';
import { WorldPools } from '@game/world/WorldPools';
import { WorldRoads } from '@game/world/WorldRoads';
import { WorldRoadside } from '@game/world/WorldRoadside';
import { WorldStreetlights } from '@game/world/WorldStreetlights';
import { WorldTerrain } from '@game/world/WorldTerrain';
import { WorldTrees } from '@game/world/WorldTrees';
import { WorldUndergrowth } from '@game/world/WorldUndergrowth';
import { WorldWind } from '@game/world/WorldWind';
import type { OpenWorld } from '@game/world/world-level';
import { createWorldUniforms } from '@game/world/world-uniforms';
import { useThree } from '@react-three/fiber';
import { Physics } from '@react-three/rapier';
import type { ReactElement, ReactNode } from 'react';
import { Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { Color } from 'three/webgpu';
import { useStore } from 'zustand';
import { AssetGallery } from './AssetGallery';
import { AssetViewer } from './AssetViewer';
import { AtmosphericWalk } from './AtmosphericWalk';
import { Crates } from './Crates';
import { CreatureShowcase } from './CreatureShowcase';
import { KitShowcase } from './KitShowcase';
import { LevelMeshes } from './LevelMeshes';
import { LevelPhysics } from './LevelPhysics';
import type { LevelEnv } from './level-env';
import { LevelEnvContext } from './level-env';
import { MaterialBalls } from './MaterialBalls';
import { Moonlight } from './Moonlight';

const ORIGIN: Vec3Tuple = [0, 0, 0];

type Lighting = LevelDef['lighting'];
/** `__DS__.lighting(patch)`: overrides parts of the level's lighting (null restores it). */
type LightingPatch = {
  readonly background?: Lighting['background'];
  readonly ambient?: Partial<Lighting['ambient']>;
  readonly moon?: Partial<Lighting['moon']>;
} | null;

type LevelSceneProps = {
  readonly level: LevelDef;
  /** The streamed open world, for a level with a `world` (P4). */
  readonly world: OpenWorld | null;
  readonly quality: QualityStore;
  /** The game clock (an open world's sky and light follow it). */
  readonly time: GameTime;
  /** The weather (an open world's sky, light, wetness and wind follow it). */
  readonly weather: Weather;
  /** Its flashes light an open world (P7.6). */
  readonly lightning: Lightning;
  /** The lamps join the volumetric light (P7.3). */
  readonly volumetrics: Volumetrics;
  /** Where an open world writes its exposure per time band (the post pipeline reads it). */
  readonly exposure: { value: number };
  /** The Other Kalaghat's blend (P15.5): the open world's sky, fog, light and rain read it. */
  readonly other?: OtherWorld;
  /** Has the scene been drawn yet (the loading screen's warm-up)? The key light waits for it. */
  readonly warm?: boolean;
  readonly surfaces: SurfaceMap;
  /** The player's position (the open world streams around it). */
  readonly pose: PlayerPose;
  /** Where an open world reports which ground has colliders yet. */
  readonly ground: GroundGate;
  /** The game's event bus (an open world's bounds report out-of-bounds players on it). */
  readonly events: GameEventBus;
  /** What the player can touch (P11.1): the doors and the POIs' spots register here. */
  readonly interactables: InteractableRegistry;
  /** Where the POIs' pickups go (P11.3). */
  readonly inventory: InventoryService;
  /** How the player changed the world (P11.10). */
  readonly deltas: WorldDeltasStore;
  /** Doors the story bars now (P16.1). */
  readonly doorBarred?: ((doorId: string) => boolean) | undefined;
  /** The surface the story asks of a pool now (P17.1); without it pools stand as found. */
  readonly poolTarget?: ((def: PoolDef) => number) | undefined;
  /** Hide spots (P13.7): the built POIs add theirs. */
  readonly hideSpots?: HideSpots;
  /** `?debug`: the collider wireframe toggle and the chunk map. */
  readonly debug: boolean;
  /** Photosensitivity mode: lamps fade instead of strobing (P18.5). */
  readonly gentle?: () => boolean;
  /** Rapier has loaded, the level's colliders exist and an open world has loaded its spawn area. */
  readonly onReady: () => void;
  /** Rendered inside `<Physics>` (the player, later creatures and props). */
  readonly children?: ReactNode;
};

/**
 * A level (ARCHITECTURE §10.6): lighting, merged static meshes, and the physics world (stepped by
 * the scheduler) with the level's colliders and crates; an open world's streamed terrain (§10.2).
 */

/** Pools stand as found without a story (the levels' first). */
const firstLevel = (def: PoolDef): number => def.levels[0]?.y ?? 0;

export function LevelScene(props: LevelSceneProps): ReactElement {
  const { level, world, quality, time, weather, exposure, surfaces, pose, ground, events } = props;
  const { debug, volumetrics, lightning, hideSpots, gentle } = props;
  const { onReady, children } = props;
  const [physicsReady, setPhysicsReady] = useState(false);
  const [worldReady, setWorldReady] = useState(false);
  const [roadsReady, setRoadsReady] = useState(false);
  const [treesReady, setTreesReady] = useState(false);
  const [propsReady, setPropsReady] = useState(false);
  const [grassReady, setGrassReady] = useState(false);
  const [roadsideReady, setRoadsideReady] = useState(false);
  const onPhysicsReady = useCallback(() => setPhysicsReady(true), []);
  const onWorldReady = useCallback(() => setWorldReady(true), []);
  const onRoadsReady = useCallback(() => setRoadsReady(true), []);
  const onTreesReady = useCallback(() => setTreesReady(true), []);
  const onPropsReady = useCallback(() => setPropsReady(true), []);
  const onGrassReady = useCallback(() => setGrassReady(true), []);
  const onRoadsideReady = useCallback(() => setRoadsideReady(true), []);
  const [streetlightsReady, setStreetlightsReady] = useState(false);
  const onStreetlightsReady = useCallback(() => setStreetlightsReady(true), []);
  const [buildingsReady, setBuildingsReady] = useState(false);
  const onBuildingsReady = useCallback(() => setBuildingsReady(true), []);
  const layersReady =
    worldReady &&
    roadsReady &&
    treesReady &&
    propsReady &&
    grassReady &&
    roadsideReady &&
    streetlightsReady &&
    buildingsReady;
  useEffect(() => {
    if (physicsReady && (world === null || layersReady)) onReady();
  }, [physicsReady, layersReady, world, onReady]);
  // An open world's layers share its chunk announcements and material uniforms.
  const [hub] = useState(createChunkHub);
  const [uniforms] = useState(() => createWorldUniforms(weather));
  // Interiors register ambient overrides here (buildings' rooms, P10.5).
  const [ambientVolumes] = useState(createAmbientVolumes);
  // Roofed spaces it doesn't rain in: the level's, buildings' roofs (P10.5).
  const [shelters] = useState(createShelters);
  useEffect(() => {
    const removers = level.shelters.map((box) => shelters.add(box));
    return () => {
      for (const remove of removers) remove();
    };
  }, [level, shelters]);
  // Lamps (streetlights, interiors' lamps) share the local light pool (P6.6).
  const [lights] = useState(() =>
    createLightManager(null, {
      selectHz: LIGHTS_TUNING.selectHz,
      ...(gentle ? { gentle } : {}),
    }),
  );
  // The navmesh (P13.1): one tile per chunk of the open world's grid (or the tuning's in test
  // levels), streamed by `LevelNav` inside the physics world.
  const nav = useMemo(
    () => createLevelNav(world ? gridOfWorld(world.grid) : gridOfLevel(NAV_TUNING)),
    [world],
  );
  // The door registry once the world's buildings mount (P13.7).
  const [doorsPort] = useState<{ current: DoorRegistry | null }>(() => ({ current: null }));
  const env = useMemo(
    (): LevelEnv => ({
      get doors() {
        return doorsPort.current;
      },
      world,
      wind: world ? uniforms.wind : null,
      shelters,
      ambientVolumes,
      lights,
      nav: nav.world,
      navDemand: nav.demand,
    }),
    [world, uniforms, shelters, ambientVolumes, lights, nav, doorsPort],
  );
  // The volume's medium follows the weather, thinning under a shelter (P7.3/P7.4).
  const scheduler = useScheduler();
  // Pinned at mount (ARCHITECTURE §18 default-camera rule).
  const [camera] = useState(useThree((s) => s.camera));
  useEffect(
    () =>
      registerVolumetricMedium(scheduler, weather, volumetrics, {
        position: camera.position,
        covered: (x, y, z) => shelters.covers(x, y, z),
      }),
    [scheduler, weather, volumetrics, camera, shelters],
  );
  // The pool's lit lamps show in the fog (its group keeps its children current on tier changes).
  useEffect(() => volumetrics.register(lights.group, LAMP_VOLUME), [volumetrics, lights]);
  // Debug and screenshots only, until time of day and lighting arrive (P6).
  const [lightingPatch, setLightingPatch] = useState<LightingPatch>(null);
  useEffect(() => exposeDebug('lighting', (patch: LightingPatch) => setLightingPatch(patch)), []);
  const lighting = useMemo(
    (): Lighting => ({
      background: lightingPatch?.background ?? level.lighting.background,
      ambient: { ...level.lighting.ambient, ...lightingPatch?.ambient },
      moon: { ...level.lighting.moon, ...lightingPatch?.moon },
    }),
    [level.lighting, lightingPatch],
  );
  const { background, ambient, moon } = lighting;
  // A test level's ambient light as linear RGB × intensity: the rain's tint there.
  const rainAmbient = useMemo((): [number, number, number] => {
    const c = new Color(level.lighting.ambient.color).multiplyScalar(
      level.lighting.ambient.intensity,
    );
    return [c.r, c.g, c.b];
  }, [level.lighting.ambient]);
  const shadowMapSize = useStore(quality, (s) => s.settings.shadows.sunMapSize);
  const backgroundArgs = useMemo(() => [background] as const, [background]);
  return (
    <>
      <color attach="background" args={backgroundArgs} />
      {world ? (
        <WorldAtmosphere
          time={time}
          weather={weather}
          lightning={lightning}
          uniforms={uniforms}
          quality={quality}
          ambient={ambientVolumes}
          exposure={exposure}
          {...(props.other ? { other: props.other } : {})}
          {...(props.warm !== undefined ? { warm: props.warm } : {})}
        />
      ) : (
        <>
          <ambientLight color={ambient.color} intensity={ambient.intensity} />
          <Moonlight moon={moon} mapSize={shadowMapSize} />
        </>
      )}
      <LevelMeshes level={level} />
      {level.showcase === 'assets' && (
        <>
          <AssetGallery origin={level.markers.gallery ?? ORIGIN} />
          <AssetViewer origin={level.markers.gallery ?? ORIGIN} />
        </>
      )}
      {level.showcase === 'materials' && <MaterialBalls origin={level.markers.balls ?? ORIGIN} />}
      <Suspense fallback={null}>
        <Physics paused timeStep="vary">
          <PhysicsStepper />
          <LevelPhysics level={level} surfaces={surfaces} onReady={onPhysicsReady} />
          <LevelNav
            nav={nav}
            pose={pose}
            ground={ground}
            hub={world ? hub : null}
            gridSide={world ? chunksPerSide(world.grid) : null}
            quality={quality}
          />
          {level.showcase === 'kit' && (
            <KitShowcase markers={level.markers} wetness={uniforms.wetness} surfaces={surfaces} />
          )}
          {level.showcase === 'creature' && (
            <CreatureShowcase markers={level.markers} player={pose} wetness={uniforms.wetness} />
          )}
          {world && (
            <WorldTerrain
              world={world}
              pose={pose}
              quality={quality}
              surfaces={surfaces}
              ground={ground}
              hub={hub}
              uniforms={uniforms}
              debug={debug}
              onReady={onWorldReady}
            />
          )}
          {world && <WorldWind uniforms={uniforms} weather={weather} pose={pose} />}
          {world && <WorldLights manager={lights} quality={quality} />}
          {world && (
            <WorldTrees
              world={world}
              hub={hub}
              uniforms={uniforms}
              quality={quality}
              pose={pose}
              surfaces={surfaces}
              onReady={onTreesReady}
            />
          )}
          {world && (
            <WorldUndergrowth
              world={world}
              hub={hub}
              uniforms={uniforms}
              quality={quality}
              pose={pose}
              surfaces={surfaces}
              onReady={onPropsReady}
            />
          )}
          {world && (
            <WorldGrass
              world={world}
              hub={hub}
              uniforms={uniforms}
              quality={quality}
              pose={pose}
              onReady={onGrassReady}
            />
          )}
          {world && (
            <WorldRoads
              world={world}
              hub={hub}
              uniforms={uniforms}
              surfaces={surfaces}
              onReady={onRoadsReady}
            />
          )}
          {world && (
            <WorldRoadside
              world={world}
              surfaces={surfaces}
              uniforms={uniforms}
              onReady={onRoadsideReady}
            />
          )}
          {world && (
            <WorldBuildings
              world={world}
              pose={pose}
              quality={quality}
              surfaces={surfaces}
              uniforms={uniforms}
              events={events}
              interactables={props.interactables}
              inventory={props.inventory}
              deltas={props.deltas}
              doorBarred={props.doorBarred}
              ambient={ambientVolumes}
              shelters={shelters}
              lights={lights}
              nav={nav}
              hideSpots={hideSpots}
              doorsPort={doorsPort}
              onReady={onBuildingsReady}
            />
          )}
          {world && (
            <WorldStreetlights
              world={world}
              time={time}
              events={events}
              lights={lights}
              uniforms={uniforms}
              onReady={onStreetlightsReady}
            />
          )}
          {world && <WorldMast world={world} time={time} uniforms={uniforms} />}
          {world && <WorldPools world={world} targetY={props.poolTarget ?? firstLevel} />}
          {world && level.script === 'script:atmospheric-walk' && (
            <AtmosphericWalk
              world={world}
              time={time}
              weather={weather}
              lightning={props.lightning}
              events={events}
            />
          )}
          {world && (
            <WorldBounds
              world={world}
              pose={pose}
              events={events}
              uniforms={uniforms}
              spawn={level.spawn.position}
            />
          )}
          <WeatherRain
            weather={weather}
            shelters={shelters}
            volumetrics={volumetrics}
            quality={quality}
            uniforms={world ? uniforms : null}
            ambient={rainAmbient}
            {...(props.other ? { other: props.other } : {})}
          />
          <AmbientParticles
            weather={weather}
            shelters={shelters}
            volumetrics={volumetrics}
            quality={quality}
            uniforms={world ? uniforms : null}
            world={world}
            ambient={rainAmbient}
          />
          <Crates level={level} />
          <LevelEnvContext value={env}>{children}</LevelEnvContext>
          {debug && <ColliderDebug />}
        </Physics>
      </Suspense>
    </>
  );
}
