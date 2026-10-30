import { POI_PREFABS } from '@content/pois';
import { GRASS_TUNING } from '@content/tuning/grass';
import { ROAD_TUNING } from '@content/tuning/roads';
import { log } from '@engine/core/log';
import { useScheduler } from '@engine/core/scheduler-react';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import {
  chunksPerSide,
  createTerrainFeatures,
  createTerrainSample,
  hashSeed,
} from '@engine/procgen';
import { createPrecompileGroup } from '@engine/render/precompile';
import type { QualityStore } from '@engine/render/quality';
import { activeBackend } from '@engine/render/renderer';
import type { RingField } from '@engine/render/ring-field';
import { createRingField } from '@engine/render/ring-field';
import { useRenderer } from '@engine/render/useRenderer';
import type { PlayerPose } from '@game/player/pose';
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import {
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  FloatType,
  Mesh,
  NearestFilter,
  RGFormat,
} from 'three/webgpu';
import type { ChunkHub } from './chunk-hub';
import { createGrassMaterial } from './grass-material';
import { BLADE_STRIDE, bladePattern, bladesPerSide, fieldSizeFor, ringFor } from './grass-plan';
import { createGrassRenderer } from './grass-renderer';
import { createGroundMask } from './poi-footprints';
import type { OpenWorld } from './world-level';
import type { WorldUniforms } from './world-uniforms';

type WorldGrassProps = {
  readonly world: OpenWorld;
  readonly hub: ChunkHub;
  readonly uniforms: WorldUniforms;
  readonly quality: QualityStore;
  readonly pose: PlayerPose;
  /** Called once the material exists (it compiles behind loading). */
  readonly onReady: () => void;
};

const grassLog = log.logger('grass');

const smooth = (from: number, to: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * The open world's grass (P5.5, ARCHITECTURE §10.2): blades in a ring round the camera,
 * independent of the chunks (`grass-renderer.ts`, `grass-material.ts`). A ring field follows the
 * camera with the ground's height and grass weight on the terrain's 1 m grid (the splat's grass
 * channels, cleared off road ribbons and water), refilled a few thousand samples a frame; the
 * patches draw only over shown chunks. The tier sets the radius and density; WebGL draws fewer
 * blades in a smaller ring. Debug: `__DS__.state().grass`, `__DS__.grass`.
 */
export function WorldGrass(props: WorldGrassProps): null {
  const { world, hub, uniforms, quality, pose, onReady } = props;
  const scheduler = useScheduler();
  const renderer = useRenderer();
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    const cleanups: (() => void)[] = [];
    const started = performance.now();
    const webgl = activeBackend(renderer) === 'webgl';
    let ring = ringFor(quality.getState().settings, webgl, GRASS_TUNING);

    // The field's sampler: height, and how much grass the ground grows there.
    const { terrain, layout } = world;
    const sample = createTerrainSample();
    const features = createTerrainFeatures(terrain.spec);
    const { ground, clearM } = GRASS_TUNING;
    const roadEdges = terrain.roads.map((road, k) => {
      const kind = layout.roads[k]?.kind;
      const ribbon = kind && ROAD_TUNING.looks[kind] ? ROAD_TUNING.ribbon.marginM : 0;
      return road.widthM / 2 + ribbon + clearM.road;
    });
    const waterEdges = terrain.channels.map((channel) => channel.widthM / 2 + clearM.water);
    const buildings = createGroundMask(layout.pois, POI_PREFABS, clearM.building);
    const sampler = (ix: number, iz: number, out: Float32Array, offset: number): void => {
      terrain.sample(ix, iz, sample);
      out[offset] = sample.height;
      let w = 0;
      for (let c = 0; c < 4; c++) w += (sample.ground[c] ?? 0) * (ground[c] ?? 0);
      if (w > 0 && buildings.inside(ix, iz)) w = 0;
      if (w > 0) {
        terrain.features(ix, iz, features);
        for (let k = 0; k < roadEdges.length && w > 0; k++) {
          const edge = roadEdges[k] ?? 0;
          w *= smooth(edge, edge + clearM.fadeM, features.roadDistanceM[k] ?? Infinity);
        }
        for (let k = 0; k < waterEdges.length && w > 0; k++) {
          const edge = waterEdges[k] ?? 0;
          w *= smooth(edge, edge + clearM.fadeM, features.channelDistanceM[k] ?? Infinity);
        }
      }
      out[offset + 1] = w;
    };
    const makeField = (radiusM: number): { field: RingField; texture: DataTexture } => {
      const size = fieldSizeFor(radiusM);
      const field = createRingField(size, 2, sampler, [0, 0]);
      const texture = new DataTexture(field.data, size, size, RGFormat, FloatType);
      texture.name = 'grass field';
      texture.magFilter = NearestFilter;
      texture.minFilter = NearestFilter;
      texture.generateMipmaps = false;
      texture.needsUpdate = true;
      return { field, texture };
    };
    let { field, texture } = makeField(ring.radiusM);
    cleanups.push(() => texture.dispose());

    const grass = createGrassMaterial(
      texture,
      field.size,
      uniforms.wind.uniforms,
      GRASS_TUNING,
      uniforms.wetness,
    );
    cleanups.push(() => grass.dispose());
    grass.radiusM.value = ring.radiusM;
    grass.density.value = ring.density;

    // Grass only over shown chunks (no blades floating where the ground hasn't streamed in).
    const side = chunksPerSide(world.grid);
    const { halfExtentM, chunkSizeM } = world.grid;
    const shownChunks = new Set<number>();
    cleanups.push(
      hub.subscribe({
        apply: (data) => shownChunks.add(data.cz * side + data.cx),
        unload: (cx, cz) => shownChunks.delete(cz * side + cx),
      }),
    );
    const shown = (x0: number, z0: number): boolean => {
      const cx = Math.floor((x0 + halfExtentM) / chunkSizeM);
      const cz = Math.floor((z0 + halfExtentM) / chunkSizeM);
      return shownChunks.has(cz * side + cx);
    };

    const { cellM } = GRASS_TUNING.patch;
    const cell = bladePattern(
      bladesPerSide(cellM, GRASS_TUNING.bladesPerM2),
      cellM,
      hashSeed('grass'),
    );
    const patches = createGrassRenderer({
      material: grass.material,
      cell,
      tuning: GRASS_TUNING,
      heightAt: terrain.height,
      shown,
    });
    scene.add(patches.group);
    cleanups.push(() => patches.dispose());
    const precompile = grassPrecompile(grass.material);
    scene.add(precompile.group);
    cleanups.push(precompile.dispose);

    cleanups.push(
      quality.subscribe((state, previous) => {
        if (state.settings === previous.settings) return;
        ring = ringFor(state.settings, webgl, GRASS_TUNING);
        grass.radiusM.value = ring.radiusM;
        grass.density.value = ring.density;
        if (fieldSizeFor(ring.radiusM) === field.size) return;
        const old = texture;
        ({ field, texture } = makeField(ring.radiusM));
        grass.setField(texture, field.size);
        old.dispose();
      }),
    );

    let visible = true;
    cleanups.push(
      scheduler.register({
        id: 'world.grass',
        phase: 'lateUpdate',
        order: 52,
        enabled: true,
        update: () => {
          if (!visible) return;
          const { x, z } = camera.position;
          if (field.update(x, z, GRASS_TUNING.samplesPerFrame)) texture.needsUpdate = true;
          patches.update(x, z, ring.radiusM, ring.density);
          grass.pusher.value.set(pose.x, pose.y, pose.z);
        },
      }),
      exposeDebugState('grass', () => ({
        ...patches.stats(),
        radiusM: ring.radiusM,
        tierRadiusM: quality.getState().settings.vegetation.grassRadiusM,
        density: ring.density,
        pending: field.pending,
      })),
      exposeDebug('grass', {
        stats: () => ({ ...patches.stats(), pending: field.pending }),
        visible: (on: boolean) => {
          visible = on;
          patches.group.visible = on;
        },
        /** Overrides the ring's density and radius and the blades' width (perf, tuning). */
        tune: (o: { density?: number; radiusM?: number; widthM?: number }) => {
          ring = { radiusM: o.radiusM ?? ring.radiusM, density: o.density ?? ring.density };
          grass.radiusM.value = ring.radiusM;
          grass.density.value = ring.density;
          if (o.widthM !== undefined) grass.widthM.value = o.widthM;
        },
        /** The field's [height, grass weight] at integer metre (ix, iz), if in the window. */
        field: (ix: number, iz: number) => {
          const at = (i: number): number => ((i % field.size) + field.size) % field.size;
          const slot = (at(iz) * field.size + at(ix)) * 2;
          return [field.data[slot], field.data[slot + 1]];
        },
        /** What the sampler computes there (no field involved). */
        sample: (ix: number, iz: number) => {
          const out = new Float32Array(2);
          sampler(ix, iz, out, 0);
          return [...out];
        },
      }),
    );
    grassLog.info(
      `grass ready: ${cell.length / BLADE_STRIDE} blades a ${cellM} m cell, ring ${ring.radiusM} m ` +
        `(${(performance.now() - started).toFixed(0)} ms)`,
    );
    onReady();

    return () => {
      for (const cleanup of cleanups.reverse()) cleanup();
    };
  }, [world, hub, uniforms, quality, pose, onReady, scheduler, renderer, scene, camera]);

  return null;
}

/** A zero-area mesh with the grass material and the patches' attribute layout. */
function grassPrecompile(material: Mesh['material']): {
  group: ReturnType<typeof createPrecompileGroup>;
  dispose(): void;
} {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  geometry.setAttribute('blade', new BufferAttribute(new Float32Array(3 * BLADE_STRIDE), 4));
  geometry.setIndex(new BufferAttribute(new Uint32Array([0, 1, 2]), 1));
  const mesh = new Mesh(geometry, material);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  const dispose = (): void => geometry.dispose();
  const group = createPrecompileGroup([mesh], { onDone: dispose });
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
