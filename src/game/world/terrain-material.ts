import { TERRAIN_TUNING } from '@content/tuning/terrain';
import { LOOKS } from '@content/world/looks';
import type { LoadedTextureSet } from '@engine/assets';
import type { SplatLayer } from '@engine/render/tsl/splat';
import { splatNodes } from '@engine/render/tsl/splat';
import { wetSurface } from '@engine/render/tsl/wetness';
import {
  attribute,
  color,
  float,
  max,
  mix,
  mx_noise_float,
  normalWorld,
  positionWorld,
  select,
  smoothstep,
  uniform,
  vec3,
  vec4,
  vertexStage,
} from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';

/** The terrain's texture sets: the four ground channels (`GROUND_MATERIALS` order), and rock. */
export type TerrainTextures = {
  readonly layers: readonly [
    LoadedTextureSet,
    LoadedTextureSet,
    LoadedTextureSet,
    LoadedTextureSet,
  ];
  readonly rock: LoadedTextureSet;
};

/**
 * The terrain's shared materials (TSL, ARCHITECTURE §9.1): `near` (with normal maps, for LOD-0
 * chunks) and `far` (without: LOD 1–2, and everywhere on Low). Both start with flat colours
 * blended by the chunks' ground weights (the `ground` attribute) and switch to the textured
 * splat (`engine/render/tsl/splat.ts`) once the texture sets have loaded. Rock covers steep
 * slopes (noise-broken, so its edges aren't contour lines) and, partly, the high rim. The
 * `wetness` uniform (0–1, shared with the roads; the weather's in P7) darkens the soil and adds a
 * water film.
 * Debug: `lodTint` (0–1) colours each chunk by its LOD (`mesh.userData.lod`).
 */
export type TerrainMaterial = {
  readonly near: MeshStandardNodeMaterial;
  readonly far: MeshStandardNodeMaterial;
  readonly lodTint: UniformNode<'float', number>;
  readonly wetness: UniformNode<'float', number>;
  /** Switches from flat colours to the textured splat; the shaders recompile once. */
  setTextures(textures: TerrainTextures): void;
  readonly textured: boolean;
  /** Debug: show the flat colours (false) or the textured splat again (perf comparisons). */
  showTextures(on: boolean): void;
  /** Debug: wireframe on both. */
  setWireframe(on: boolean): void;
  readonly wireframe: boolean;
  dispose(): void;
};

/** World metres per cycle of the noise that roughens the rock line. */
const ROCK_NOISE_SCALE_M = 9;
/** A texture set without a size tiles at this (metres). */
const DEFAULT_TILE_M = 2;

type Graph = { color: Node<'vec4'>; roughness: Node<'float'>; normal: Node<'vec3'> | null };

export function createTerrainMaterial(
  wetness: UniformNode<'float', number> = uniform(0),
): TerrainMaterial {
  const tuning = TERRAIN_TUNING.material;
  const weights = attribute('ground', 'vec4');
  const slope = float(1).sub(normalWorld.y);
  const noisySlope = slope.add(
    // Low-frequency: per vertex, interpolated (cheap).
    vertexStage(mx_noise_float(positionWorld.div(ROCK_NOISE_SCALE_M))).mul(tuning.rockSlopeNoise),
  );
  const { from, full } = TERRAIN_TUNING.rockSlope;
  const rockAmount = max(
    smoothstep(from, full, noisySlope),
    smoothstep(tuning.rockAbove.fromM, tuning.rockAbove.fullM, positionWorld.y).mul(
      tuning.rockAbove.max,
    ),
  );

  const lodTint = uniform(0);
  const lod = uniform(0).onObjectUpdate(({ object }) => {
    const value: unknown = object?.userData.lod;
    return typeof value === 'number' ? value : 0;
  });
  const lodColor = select(
    lod.lessThan(0.5),
    vec3(0.9, 0.25, 0.2),
    select(lod.lessThan(1.5), vec3(0.25, 0.8, 0.3), vec3(0.25, 0.4, 0.95)),
  );

  const near = new MeshStandardNodeMaterial();
  near.name = 'terrain (near)';
  const far = new MeshStandardNodeMaterial();
  far.name = 'terrain (far)';
  for (const material of [near, far]) material.metalness = 0;
  let textured = false;

  /** Wetness, then the LOD tint, on top of a surface. */
  const finish = (
    surface: { color: Node<'vec3'>; roughness: Node<'float'> },
    normal: Node<'vec3'> | null,
  ): Graph => {
    const wet = wetSurface(
      { color: surface.color, roughness: surface.roughness, metalness: float(0) },
      { wetness, porosity: tuning.porosity },
    );
    return { color: vec4(mix(wet.color, lodColor, lodTint), 1), roughness: wet.roughness, normal };
  };
  const show = (material: MeshStandardNodeMaterial, graph: Graph): void => {
    material.colorNode = graph.color;
    material.roughnessNode = graph.roughness;
    material.normalNode = graph.normal;
    material.needsUpdate = true;
  };

  // Flat colours until the textures arrive.
  const { grass, forestFloor, mud, gravel } = LOOKS.ground;
  const flatColor = color(grass)
    .mul(weights.x)
    .add(color(forestFloor).mul(weights.y))
    .add(color(mud).mul(weights.z))
    .add(color(gravel).mul(weights.w));
  const flatGraph = finish(
    { color: mix(flatColor, color(LOOKS.stone), rockAmount), roughness: float(0.95) },
    null,
  );
  let nearGraph: Graph | null = null;
  let farGraph: Graph | null = null;
  show(near, flatGraph);
  show(far, flatGraph);

  return {
    near,
    far,
    lodTint,
    wetness,
    setTextures(textures) {
      const layer = (set: LoadedTextureSet, roughness: number): SplatLayer => {
        const { albedo, normal } = set.maps;
        if (!albedo) throw new Error('[terrain] a ground texture set has no albedo');
        return {
          albedo,
          sizeM: set.sizeM ?? DEFAULT_TILE_M,
          roughness,
          ...(normal ? { normal } : {}),
        };
      };
      const [l0, l1, l2, l3] = textures.layers;
      const [t0, t1, t2, t3] = tuning.layers;
      const options = {
        layers: [
          layer(l0, t0.roughness),
          layer(l1, t1.roughness),
          layer(l2, t2.roughness),
          layer(l3, t3.roughness),
        ] as const,
        weights,
        rock: layer(textures.rock, tuning.rock.roughness),
        rockAmount,
        normalOf: [
          t0.normalFrom ?? 0,
          t1.normalFrom ?? 1,
          t2.normalFrom ?? 2,
          t3.normalFrom ?? 3,
        ] as const,
        blendHeight: tuning.blendHeight,
        blendDepth: tuning.blendDepth,
        breakup: tuning.breakup,
        uvWarp: tuning.uvWarp,
        detailFade: tuning.detailFade,
        macro: tuning.macro,
      };
      const nearSplat = splatNodes({ ...options, normals: true });
      const farSplat = splatNodes({ ...options, normals: false });
      nearGraph = finish(nearSplat, nearSplat.normal);
      farGraph = finish(farSplat, null);
      show(near, nearGraph);
      show(far, farGraph);
      textured = true;
    },
    get textured() {
      return textured;
    },
    showTextures(on) {
      show(near, on && nearGraph ? nearGraph : flatGraph);
      show(far, on && farGraph ? farGraph : flatGraph);
    },
    setWireframe(on) {
      near.wireframe = on;
      far.wireframe = on;
    },
    get wireframe() {
      return near.wireframe;
    },
    dispose: () => {
      near.dispose();
      far.dispose();
    },
  };
}
