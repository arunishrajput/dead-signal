import type { LevelDef, Vec3Tuple } from '@content/schemas/level.schema';
import { ColliderDebug } from '@engine/physics/ColliderDebug';
import { PhysicsStepper } from '@engine/physics/PhysicsStepper';
import type { QualityStore } from '@engine/render/quality';
import type { SurfaceMap } from '@game/world/surface-map';
import { WorldTerrain } from '@game/world/WorldTerrain';
import type { OpenWorld } from '@game/world/world-level';
import { Physics } from '@react-three/rapier';
import type { ReactElement, ReactNode } from 'react';
import { Suspense, useMemo } from 'react';
import { useStore } from 'zustand';
import { AssetGallery } from './AssetGallery';
import { AssetViewer } from './AssetViewer';
import { Crates } from './Crates';
import { LevelMeshes } from './LevelMeshes';
import { LevelPhysics } from './LevelPhysics';
import { MaterialBalls } from './MaterialBalls';
import { Moonlight } from './Moonlight';

const ORIGIN: Vec3Tuple = [0, 0, 0];

type LevelSceneProps = {
  readonly level: LevelDef;
  /** The streamed open world, for a level with a `world` (P4). */
  readonly world: OpenWorld | null;
  readonly quality: QualityStore;
  readonly surfaces: SurfaceMap;
  /** `?debug`: the collider wireframe toggle. */
  readonly debug: boolean;
  /** Rapier has loaded and the level's colliders exist. */
  readonly onReady: () => void;
  /** Rendered inside `<Physics>` (the player, later creatures and props). */
  readonly children?: ReactNode;
};

/**
 * A hand-built level (ARCHITECTURE §10.6): lighting, merged static meshes, and the physics world
 * (stepped by the scheduler) with the level's colliders and crates.
 */
export function LevelScene(props: LevelSceneProps): ReactElement {
  const { level, world, quality, surfaces, debug, onReady, children } = props;
  const { background, ambient, moon } = level.lighting;
  const shadowMapSize = useStore(quality, (s) => s.settings.shadows.sunMapSize);
  const backgroundArgs = useMemo(() => [background] as const, [background]);
  return (
    <>
      <color attach="background" args={backgroundArgs} />
      <ambientLight color={ambient.color} intensity={ambient.intensity} />
      <Moonlight moon={moon} mapSize={shadowMapSize} />
      <LevelMeshes level={level} />
      {level.showcase === 'assets' && (
        <>
          <AssetGallery origin={level.markers.gallery ?? ORIGIN} />
          <AssetViewer origin={level.markers.gallery ?? ORIGIN} />
        </>
      )}
      {level.showcase === 'materials' && <MaterialBalls origin={level.markers.balls ?? ORIGIN} />}
      {world && <WorldTerrain world={world} />}
      <Suspense fallback={null}>
        <Physics paused timeStep="vary">
          <PhysicsStepper />
          <LevelPhysics level={level} surfaces={surfaces} onReady={onReady} />
          <Crates level={level} />
          {children}
          {debug && <ColliderDebug />}
        </Physics>
      </Suspense>
    </>
  );
}
