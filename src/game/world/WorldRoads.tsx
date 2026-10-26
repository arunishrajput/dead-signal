import type { RoadKind } from '@content/schemas/world.schema';
import { ROAD_TUNING } from '@content/tuning/roads';
import { log } from '@engine/core/log';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { COLLISION } from '@engine/physics/groups';
import type { Collider } from '@engine/physics/rapier';
import { removeColliders } from '@engine/physics/rapier';
import { chunksPerSide } from '@engine/procgen';
import { createPrecompileGroup, warmInPlace } from '@engine/render/precompile';
import { useTextureSets } from '@game/assets/useAsset';
import type { AssetId } from '@generated/assets';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { ChunkHub } from './chunk-hub';
import type { RoadMaterial } from './road-material';
import { createRoadMaterial } from './road-material';
import { createRoadFurniture, createRoadMeshes } from './road-meshes';
import { planRoads } from './roads';
import type { SurfaceMap } from './surface-map';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';
import { wetInputs } from './world-uniforms';

type WorldRoadsProps = {
  readonly world: OpenWorld;
  /** The terrain's chunks: road pieces show and hide with them. */
  readonly hub: ChunkHub;
  readonly uniforms: WorldUniforms;
  readonly surfaces: SurfaceMap;
  /** Called once the road materials have their textures (shaders compile behind loading). */
  readonly onReady: () => void;
};

const roadLog = log.logger('roads');
/** Readiness stops waiting for the texture sets after this long (they failed): flat colours. */
const TEXTURE_WAIT_MS = 20_000;

/** Every texture a road look uses, once each (a fixed list for `useTextureSets`). */
const ROAD_TEXTURES: readonly AssetId[] = [
  ...new Set(Object.values(ROAD_TUNING.looks).map((look) => look.texture)),
];

const _q = new Quaternion();
const _up = new Vector3(0, 1, 0);

/**
 * The open world's road network (P5.1, ARCHITECTURE §10.2): ribbons laid on the graded terrain
 * with one material per kind (`road-material.ts`), shown and hidden with their terrain chunks;
 * milestones and kerbs; static colliders for the milestones (created once, removed only on
 * unmount: Known Issues, Rapier removals). Debug: `__DS__.roads`, `__DS__.state().roads`.
 */
export function WorldRoads(props: WorldRoadsProps): null {
  const { world, hub, uniforms, surfaces, onReady } = props;
  const scene = useThree((s) => s.scene);
  const { world: physics, rapier } = useRapier();
  const sets = useTextureSets(ROAD_TEXTURES);
  const latestSets = useRef(sets);
  latestSets.current = sets;
  const materials = useRef<Map<RoadKind, RoadMaterial> | null>(null);
  const ready = useRef(false);
  /** Gives each material its set once loaded; reports ready when all are textured. */
  const applyTextures = useRef((): void => {});
  applyTextures.current = () => {
    const byKind = materials.current;
    if (!byKind) return;
    for (const [kind, entry] of byKind) {
      const look = ROAD_TUNING.looks[kind];
      const set = look ? latestSets.current[ROAD_TEXTURES.indexOf(look.texture)] : null;
      if (set && !entry.textured) entry.setTextures(set);
    }
    if (!ready.current && [...byKind.values()].every((entry) => entry.textured)) {
      ready.current = true;
      onReady();
    }
  };

  useEffect(() => {
    const started = performance.now();
    const plan = planRoads(world);
    const byKind = new Map<RoadKind, RoadMaterial>();
    for (const { kind } of plan.ribbons) {
      const look = ROAD_TUNING.looks[kind];
      if (look) byKind.set(kind, createRoadMaterial(look, ROAD_TUNING.ribbon, wetInputs(uniforms)));
    }
    materials.current = byKind;
    ready.current = false;
    const materialFor = (kind: RoadKind) => {
      const entry = byKind.get(kind);
      if (!entry) throw new Error(`[roads] no material for ${kind}`);
      return entry.material;
    };
    const meshes = createRoadMeshes(plan, materialFor, chunksPerSide(world.grid));
    const furniture = createRoadFurniture(plan, ROAD_TUNING);
    const precompileMeshes = meshes.precompileMeshes();
    const disposePrecompile = (): void => {
      for (const mesh of precompileMeshes) mesh.geometry.dispose();
    };
    const precompile = createPrecompileGroup(precompileMeshes, { onDone: disposePrecompile });
    scene.add(meshes.group, furniture.group, precompile);
    // The furniture is instanced (keyed per object): warm the real meshes, shadows included.
    const restoreCulling = warmInPlace(furniture.group);
    applyTextures.current();

    // Milestones are solid; kerbs are low enough to step over (the controller's autostep).
    const m = ROAD_TUNING.milestones;
    const colliders: Collider[] = plan.milestones.map((stone) => {
      const size = stone.km ? m.km : m.small;
      _q.setFromAxisAngle(_up, stone.yaw);
      const collider = physics.createCollider(
        rapier.ColliderDesc.cuboid(size.widthM / 2, size.heightM / 2, size.depthM / 2)
          .setTranslation(stone.x, stone.y + size.heightM / 2, stone.z)
          .setRotation({ x: _q.x, y: _q.y, z: _q.z, w: _q.w })
          .setCollisionGroups(COLLISION.worldStatic),
      );
      surfaces.set(collider.handle, 'stone');
      return collider;
    });

    const unsubscribe = hub.subscribe({
      apply: (data) => meshes.show(data.cx, data.cz),
      unload: (cx, cz) => meshes.hide(cx, cz),
    });
    roadLog.info(
      `${plan.ribbons.reduce((n, r) => n + r.pieces.length, 0)} road pieces, ${plan.milestones.length} milestones, ${plan.kerbs.length} kerbs (${(performance.now() - started).toFixed(0)} ms)`,
    );

    const removers = [
      exposeDebugState('roads', () => ({
        shown: meshes.shown,
        made: meshes.made,
        milestones: furniture.counts.milestones,
        kerbs: furniture.counts.kerbs,
        textured: [...byKind.values()].every((r) => r.textured),
      })),
      exposeDebug('roads', {
        stats: () => ({ shown: meshes.shown, made: meshes.made, ...furniture.counts }),
        /** Milestones as [x, y, z, km] (screenshots, tests). */
        milestones: () => plan.milestones.map((s) => [s.x, s.y, s.z, s.km] as const),
        visible: (on: boolean) => {
          meshes.group.visible = on;
          furniture.group.visible = on;
        },
      }),
    ];

    // Ready once textured, or after the wait (flat colours then).
    const waitTimer = setTimeout(() => {
      if (ready.current) return;
      ready.current = true;
      roadLog.warn('road textures missing: flat colours');
      onReady();
    }, TEXTURE_WAIT_MS);

    return () => {
      restoreCulling();
      clearTimeout(waitTimer);
      for (const remove of removers) remove();
      unsubscribe();
      for (const collider of colliders) surfaces.delete(collider.handle);
      removeColliders(physics, colliders);
      if (precompile.parent) {
        precompile.removeFromParent();
        disposePrecompile();
      }
      scene.remove(meshes.group);
      meshes.dispose();
      furniture.dispose();
      for (const entry of byKind.values()) entry.material.dispose();
      materials.current = null;
    };
  }, [world, hub, uniforms, surfaces, onReady, scene, physics, rapier]);

  // Texture sets apply as they land.
  useEffect(() => {
    if (sets.some((set) => set !== null)) applyTextures.current();
  }, [sets]);

  return null;
}
