import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import { registerOverlayLine } from '@engine/debug/overlay';
import { registerDebugFolder } from '@engine/debug/panel';
import type { TerrainChunkData } from '@engine/procgen';
import { chunksPerSide, SCATTER_STRIDE } from '@engine/procgen';
import { createPrecompileGroup } from '@engine/render/precompile';
import type { QualityStore } from '@engine/render/quality';
import type { StreamingBudget, StreamingRadii } from '@engine/streaming/chunk-streamer';
import { createChunkStreamer } from '@engine/streaming/chunk-streamer';
import { createGridOverlay } from '@engine/streaming/grid-overlay';
import { useTextureSet } from '@game/assets/useAsset';
import type { PlayerPose } from '@game/player/pose';
import { useThree } from '@react-three/fiber';
import { useRapier } from '@react-three/rapier';
import { useEffect, useRef } from 'react';
import type { Material } from 'three/webgpu';
import { BufferAttribute, BufferGeometry, Mesh } from 'three/webgpu';
import type { ChunkHub } from './chunk-hub';
import type { GroundGate } from './ground-gate';
import { resetGroundGate } from './ground-gate';
import type { SurfaceMap } from './surface-map';
import { createTerrainColliders } from './terrain-colliders';
import type { TerrainMaterial, TerrainTextures } from './terrain-material';
import { createTerrainMaterial } from './terrain-material';
import { createTerrainMeshes } from './terrain-meshes';
import { createTerrainSurface } from './terrain-surface';
import { createTerrainWorkers } from './terrain-workers';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

type WorldTerrainProps = {
  readonly world: OpenWorld;
  /** The player's position: the streaming focus. */
  readonly pose: PlayerPose;
  readonly quality: QualityStore;
  /** Where the terrain colliders register their (positional) surface. */
  readonly surfaces: SurfaceMap;
  /** Installed while the terrain runs: there is ground where a chunk has its collider. */
  readonly ground: GroundGate;
  /** Where built and unloaded chunks are announced (roads, scatter). */
  readonly hub: ChunkHub;
  readonly uniforms: WorldUniforms;
  /** `?debug`: the chunk-grid overlay. */
  readonly debug: boolean;
  /**
   * Called once every chunk within the ready radius of the spawn is built and the material has
   * its textures (so its shader compiles behind the loading screen). Keep it stable.
   */
  readonly onReady: () => void;
};

const terrainLog = log.logger('terrain');
const OVERLAY_HZ = 5;
/** Readiness stops waiting for the texture sets after this long (they failed): flat colours. */
const TEXTURE_WAIT_MS = 20_000;

/**
 * The open world's terrain (ARCHITECTURE §10.2): chunk workers, the chunk streamer run by the
 * `world.streaming` system around the player, and one mesh per chunk sharing the terrain
 * splat material (P4.5, P4.7: textured once its five texture sets load). Until the spawn area is
 * ready it builds with the loading budget (behind the loading screen); then with the play budget
 * (1 build, 1.5 ms per frame). The load distance follows the quality tier's view distance.
 * Debug: `__DS__.state().streaming`, `__DS__.terrain` (`generate`, `stats`, `chunk`, `lodTint`,
 * `wireframe`, `wetness`, `streaming`), an overlay line, the Terrain panel folder and, with
 * `?debug`, the chunk map.
 */
export function WorldTerrain(props: WorldTerrainProps): null {
  const { world, pose, quality, surfaces, ground, hub, uniforms, debug, onReady } = props;
  const scheduler = useScheduler();
  const scene = useThree((s) => s.scene);
  const { world: physics, rapier } = useRapier();
  const [l0, l1, l2, l3, rock] = [
    useTextureSet(TERRAIN_TUNING.material.layers[0].texture),
    useTextureSet(TERRAIN_TUNING.material.layers[1].texture),
    useTextureSet(TERRAIN_TUNING.material.layers[2].texture),
    useTextureSet(TERRAIN_TUNING.material.layers[3].texture),
    useTextureSet(TERRAIN_TUNING.material.rock.texture),
  ];
  // The loaded texture sets, and the live material: whichever arrives second applies them.
  const textures = useRef<TerrainTextures | null>(null);
  const material = useRef<TerrainMaterial | null>(null);
  useEffect(() => {
    textures.current = l0 && l1 && l2 && l3 && rock ? { layers: [l0, l1, l2, l3], rock } : null;
    const live = material.current;
    if (textures.current && live && !live.textured) live.setTextures(textures.current);
  }, [l0, l1, l2, l3, rock]);

  useEffect(() => {
    const tuning = TERRAIN_TUNING.streaming;
    const { grid } = world;
    const side = chunksPerSide(grid);
    const workers = createTerrainWorkers({ spec: world.spec, grid, scatter: world.scatter });
    // Chunks whose scatter arrived: it doesn't depend on the LOD, so later jobs skip it.
    const scattered = new Map<number, number>();
    let scatterMsMax = 0;
    let scatterMsTotal = 0;
    let scatterJobs = 0;
    const keyOf = (cx: number, cz: number): number => cz * side + cx;
    const radiiFor = (rings: number): StreamingRadii => ({
      loadM: rings * grid.chunkSizeM,
      loadHysteresisM: tuning.loadHysteresisM,
      lodM: tuning.lodM,
      lodHysteresisM: tuning.lodHysteresisM,
      colliderM: tuning.colliderM,
      colliderHysteresisM: tuning.colliderHysteresisM,
    });
    const maxInFlight = workers.size + tuning.extraInFlight;
    const loadingBudget: StreamingBudget = {
      buildsPerFrame: tuning.loadingBuildsPerFrame,
      budgetMs: tuning.loadingBudgetMs,
      maxInFlight,
    };
    const playBudget: StreamingBudget = {
      buildsPerFrame: tuning.buildsPerFrame,
      budgetMs: tuning.budgetMs,
      maxInFlight,
    };

    const terrainMaterial = createTerrainMaterial(uniforms.wetness);
    if (textures.current) terrainMaterial.setTextures(textures.current);
    material.current = terrainMaterial;
    // Normal maps on LOD-0 chunks only (their detail has faded out by the LOD-1 distance), and
    // nowhere on Low.
    const materialFor = (lod: number) =>
      lod > 0 || quality.getState().settings.tier === 'low'
        ? terrainMaterial.far
        : terrainMaterial.near;
    const meshes = createTerrainMeshes(materialFor, side);
    scene.add(meshes.group);
    const colliders = createTerrainColliders({
      world: physics,
      rapier,
      grid,
      surfaces,
      surface: createTerrainSurface(world),
    });
    ground.ready = colliders.covers;
    const streamer = createChunkStreamer<TerrainChunkData>({
      chunksPerSide: side,
      chunkSizeM: grid.chunkSizeM,
      halfExtentM: grid.halfExtentM,
      radii: radiiFor(quality.getState().settings.viewDistanceRings),
      budget: loadingBudget,
      priority: tuning.priority,
      hooks: {
        generate: (cx, cz, want, signal) =>
          workers.run(
            {
              cx,
              cz,
              lod: want.lod,
              collider: want.collider,
              scatter: world.scatter !== null && !scattered.has(keyOf(cx, cz)),
            },
            { signal },
          ),
        apply: (cx, cz, data) => {
          meshes.set(data);
          colliders.set(data);
          if (data.scatter) {
            let count = 0;
            for (const layer of data.scatter) count += layer.data.length / SCATTER_STRIDE;
            scattered.set(keyOf(cx, cz), count);
            scatterMsMax = Math.max(scatterMsMax, data.scatterMs);
            scatterMsTotal += data.scatterMs;
            scatterJobs++;
          }
          hub.apply(data);
        },
        dropCollider: (cx, cz) => colliders.remove(cx, cz),
        unload: (cx, cz) => {
          meshes.remove(cx, cz);
          colliders.remove(cx, cz);
          scattered.delete(keyOf(cx, cz));
          hub.unload(cx, cz);
        },
        onError: (cx, cz, error) => terrainLog.warn(`chunk ${cx},${cz} failed; retrying`, error),
      },
    });
    const unsubscribeQuality = quality.subscribe((state, previous) => {
      const rings = state.settings.viewDistanceRings;
      if (rings !== previous.settings.viewDistanceRings) streamer.setRadii(radiiFor(rings));
      if (state.settings.tier !== previous.settings.tier) meshes.refreshMaterials();
    });

    const focus = { x: pose.x, z: pose.z, viewX: 0, viewZ: -1, moveX: 0, moveZ: 0 };
    let lastX = pose.x;
    let lastZ = pose.z;
    let ready = false;
    let warm: ReturnType<typeof terrainPrecompile> | null = null;
    let paused = false;
    const startedAt = performance.now();
    const removers = [
      scheduler.register({
        id: 'world.streaming',
        phase: 'streaming',
        enabled: true,
        update: () => {
          if (paused) return;
          const dx = pose.x - lastX;
          const dz = pose.z - lastZ;
          const moved = Math.hypot(dx, dz);
          focus.moveX = moved > 1e-4 ? dx / moved : 0;
          focus.moveZ = moved > 1e-4 ? dz / moved : 0;
          lastX = pose.x;
          lastZ = pose.z;
          focus.x = pose.x;
          focus.z = pose.z;
          // Yaw 0 faces −z, positive turns left.
          focus.viewX = -Math.sin(pose.yawRad);
          focus.viewZ = -Math.cos(pose.yawRad);
          streamer.update(focus);
          const textured =
            terrainMaterial.textured || performance.now() - startedAt > TEXTURE_WAIT_MS;
          if (!ready && textured && streamer.settled(tuning.readyRadiusM)) {
            if (!terrainMaterial.textured)
              terrainLog.warn('terrain textures missing: flat colours');
            ready = true;
            streamer.setBudget(playBudget);
            // The loading compile sees the spawn chunks at whatever LOD they've reached: warm
            // both materials, so the first LOD-0 chunk after it doesn't compile in play.
            warm = terrainPrecompile([terrainMaterial.near, terrainMaterial.far]);
            scene.add(warm.group);
            terrainLog.info(`spawn area ready (${streamer.stats().chunks.active} chunks)`);
            onReady();
          }
        },
      }),
      exposeDebugState('streaming', () => ({
        ...streamer.stats(),
        meshes: meshes.count,
        triangles: meshes.triangles(),
        physicsColliders: colliders.count,
        pooledColliders: colliders.pooled,
        pool: workers.stats(),
        scatter: {
          chunks: scattered.size,
          instances: [...scattered.values()].reduce((a, b) => a + b, 0),
          msMax: scatterMsMax,
          msMean: scatterMsTotal / Math.max(1, scatterJobs),
        },
      })),
      exposeDebug('terrain', {
        // A worker round trip, for tests: builds one chunk and summarizes it.
        generate: async (cx: number, cz: number, lod = 0, collider = false) => {
          const started = performance.now();
          const data = await workers.run({ cx, cz, lod, collider });
          return {
            cx: data.cx,
            cz: data.cz,
            lod: data.lod,
            side: data.side,
            vertices: data.positions.length / 3,
            minY: data.minY,
            maxY: data.maxY,
            colliderHeights: data.colliderHeights?.length ?? 0,
            // The worker's corner height against the main thread's terrain.
            cornerY: data.positions[1],
            expectedCornerY: world.terrain.height(data.originX, data.originZ),
            buildMs: data.buildMs,
            roundTripMs: performance.now() - started,
          };
        },
        stats: () => ({ streaming: streamer.stats(), pool: workers.stats() }),
        /** The main thread's terrain height (what the ground should be). */
        heightAt: (x: number, z: number) => world.terrain.height(x, z),
        /** A road's compiled centerline as [x, z] points about `stepM` apart (perf route). */
        road: (id: string, stepM = 4) => {
          const road = world.terrain.roads[world.layout.roads.findIndex((r) => r.id === id)];
          if (!road) return null;
          const { line } = road;
          const points: [number, number][] = [];
          let next = 0;
          for (let i = 0; i < line.count; i++) {
            const s = line.s[i] ?? 0;
            if (s < next && i < line.count - 1) continue;
            points.push([line.x[i] ?? 0, line.z[i] ?? 0]);
            next = s + stepM;
          }
          return points;
        },
        chunk: (cx: number, cz: number) => ({
          state: streamer.stateOf(cx, cz),
          shown: streamer.shownOf(cx, cz),
        }),
        resetMax: () => streamer.resetMax(),
        /** Stops (false) or resumes streaming, e.g. to test the player's ground hold. */
        streaming: (on: boolean) => {
          paused = !on;
        },
        lodTint: (on: boolean) => {
          terrainMaterial.lodTint.value = on ? 1 : 0;
        },
        wireframe: (on: boolean) => terrainMaterial.setWireframe(on),
        wetness: (value: number) => {
          terrainMaterial.wetness.value = value;
        },
        textured: () => terrainMaterial.textured,
        textures: (on: boolean) => terrainMaterial.showTextures(on),
      }),
      registerDebugFolder('Terrain', {
        lodTint: {
          kind: 'toggle',
          get: () => terrainMaterial.lodTint.value > 0,
          set: (on) => {
            terrainMaterial.lodTint.value = on ? 1 : 0;
          },
        },
        wireframe: {
          kind: 'toggle',
          get: () => terrainMaterial.wireframe,
          set: (on) => terrainMaterial.setWireframe(on),
        },
        wetness: {
          kind: 'number',
          min: 0,
          max: 1,
          step: 0.05,
          get: () => terrainMaterial.wetness.value,
          set: (value) => {
            terrainMaterial.wetness.value = value;
          },
        },
      }),
      registerOverlayLine('streaming', () => {
        const s = streamer.stats();
        return `chunks ${s.chunks.active} active (${s.lods.join('/')} by LOD, ${s.colliders} colliders, ${(meshes.triangles() / 1000).toFixed(0)}k tris) · ${s.chunks.requested + s.chunks.generating} pending · build ${s.buildMsLastUpdate.toFixed(2)} ms (max ${s.buildMsMax.toFixed(2)})`;
      }),
    ];
    if (debug) {
      const overlay = createGridOverlay({ chunksPerSide: side, halfExtentM: grid.halfExtentM });
      const snapshot = new Uint8Array(side * side);
      removers.push(
        scheduler.register({
          id: 'world.streaming-overlay',
          phase: 'lateUpdate',
          tickHz: OVERLAY_HZ,
          enabled: true,
          update: () =>
            overlay.draw(streamer.snapshot(snapshot), pose.x, pose.z, focus.viewX, focus.viewZ),
        }),
        () => overlay.dispose(),
      );
    }
    return () => {
      warm?.dispose();
      for (const remove of removers) remove();
      unsubscribeQuality();
      streamer.dispose();
      hub.clear();
      workers.dispose();
      scene.remove(meshes.group);
      meshes.dispose();
      material.current = null;
      terrainMaterial.dispose();
      resetGroundGate(ground);
      colliders.dispose();
    };
  }, [
    world,
    pose,
    quality,
    surfaces,
    ground,
    hub,
    uniforms,
    debug,
    onReady,
    scheduler,
    scene,
    physics,
    rapier,
  ]);

  return null;
}

/** Zero-area chunks with each terrain material and the chunks' attribute layout. */
function terrainPrecompile(materials: readonly Material[]): {
  group: ReturnType<typeof createPrecompileGroup>;
  dispose(): void;
} {
  const geometries: BufferGeometry[] = [];
  const meshes = materials.map((material) => {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(9), 3));
    g.setAttribute('ground', new BufferAttribute(new Uint8Array(12), 4, true));
    g.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2]), 1));
    geometries.push(g);
    const mesh = new Mesh(g, material);
    mesh.receiveShadow = true;
    return mesh;
  });
  const dispose = (): void => {
    for (const g of geometries) g.dispose();
  };
  const group = createPrecompileGroup(meshes, { onDone: dispose });
  return {
    group,
    dispose: () => {
      if (group.parent) {
        group.removeFromParent();
        dispose();
      }
    },
  };
}
