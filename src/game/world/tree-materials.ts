import type { TreeSpecies } from '@content/tuning/trees';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import type { LoadedTextureSet } from '@engine/assets';
import { noiseTex } from '@engine/render/tsl/noise-texture';
import { perturbNormal } from '@engine/render/tsl/normal-frame';
import { windSway } from '@engine/render/tsl/sway';
import { rgb } from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import type { WindUniforms } from '@engine/render/wind';
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  fwidth,
  log2,
  max,
  mix,
  normalGeometry,
  positionGeometry,
  smoothstep,
  texture,
  uv,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Node, Texture } from 'three/webgpu';
import { DoubleSide, MeshBasicNodeMaterial, MeshStandardNodeMaterial } from 'three/webgpu';
import type { LodUniforms } from './instanced-material';
import { depthPrepass, lodMask, perInstance, placeNormal, placeVertex } from './instanced-material';

/**
 * Tree materials (P5.3, TSL). Trees are instanced in the shader, not with `InstancedMesh`: a plain
 * mesh at the origin over an `InstancedBufferGeometry` whose `instanceA` = (root x, y, z, scale)
 * and `instanceB` = (yaw, phase, model, 0) per tree. three keys `InstancedMesh` shader builds by
 * object, so every bucket would build its own; plain meshes share one build per material and
 * attribute layout, and a pre-compile mesh warms the real thing (ARCHITECTURE §9.1).
 *
 * Every material sways with the wind (`engine/render/tsl/sway.ts`) and fades by its LOD band,
 * computed per tree from the camera's distance to its root (xz), so a tree dissolves from one LOD
 * into the next without CPU bookkeeping: the nearer LOD's pixels survive where opacity > a 4×4
 * Bayer threshold, the farther LOD's where it doesn't, so the two complement each other.
 */

/** The vertex's world position: turned, scaled, placed on the root, swayed. */
function placed(species: TreeSpecies, wind: WindUniforms, flutter: Node<'float'>): Node<'vec3'> {
  const t = perInstance();
  const h = positionGeometry.y.div(species.recipe.heightM).clamp(0, 1.2);
  return placeVertex().add(
    windSway(wind, {
      root: t.root.xz,
      phase: t.phase,
      bend: h.mul(h),
      amplitudeM: species.sway.amplitudeM,
      swayHz: species.sway.swayHz,
      flutter: {
        weight: flutter,
        amplitudeM: species.sway.flutterM,
        hz: species.sway.flutterHz,
      },
      flutterAt: positionGeometry,
    }),
  );
}

/** Bark: the texture set tiled in metres round and up the bark, tinted, mossy low down. */
function barkSurface(species: TreeSpecies, set: LoadedTextureSet | null) {
  const tint = rgb(species.bark.tint);
  const tile = uv().div(set?.sizeM ?? 2);
  const albedo = set?.maps.albedo;
  const base = albedo ? texture(albedo, tile).rgb.mul(tint) : tint.mul(0.25);
  const n = placeNormal();
  // Moss: on upward faces and the lower trunk, patchy.
  const low = smoothstep(4, 0.5, positionGeometry.y);
  const up = smoothstep(-0.2, 0.6, n.world.y);
  const patches = noiseTex(uv(), 0.6, 2).x;
  const moss = smoothstep(0.45, 0.6, patches.mul(low.mul(0.6).add(up.mul(0.6))))
    .mul(species.bark.moss)
    .clamp(0, 1);
  const color = mix(base, rgb('#3a4a24').mul(base.length().mul(2.5).add(0.4)), moss);
  const orm = set?.maps.orm;
  const roughness = orm ? texture(orm, tile).g.max(0.6) : float(0.9);
  const normal = set?.maps.normal
    ? perturbNormal(n.view, texture(set.maps.normal, tile).xyz.mul(2).sub(1), tile)
    : n.view;
  return { color, roughness: mix(roughness, float(0.95), moss), normal };
}

/** Foliage: the atlas cell tinted dark → light by its shading channel. */
function foliageSurface(species: TreeSpecies, atlas: Texture, atlasPx: readonly [number, number]) {
  const sample = texture(atlas, uv());
  // Coverage thins as mip levels average needles away: lift alpha with the mip level.
  const texel = max(fwidth(uv().x).mul(atlasPx[0]), fwidth(uv().y).mul(atlasPx[1]));
  const level = log2(texel.max(1));
  const alpha = sample.a.mul(float(1).add(level.mul(0.35)));
  const color = mix(rgb(species.foliage.dark), rgb(species.foliage.light), sample.r);
  return { color, alpha };
}

export type TreeMaterials = {
  /** Wood and foliage per LOD (0, 1), shader-instanced (`instanceA`, `instanceB`). */
  readonly bark: readonly [MeshStandardNodeMaterial, MeshStandardNodeMaterial];
  readonly foliage: readonly [MeshStandardNodeMaterial, MeshStandardNodeMaterial];
  /**
   * Foliage depth prepass per LOD: drawn first, alpha-tested, depth only, so the lit foliage pass
   * (which doesn't write depth) shades only the front layer of overlapping cards.
   */
  readonly foliageDepth: readonly [MeshBasicNodeMaterial, MeshBasicNodeMaterial];
  /** Unlit colour and view-space normals for the impostor bake (plain meshes, no sway). */
  readonly bake: {
    readonly albedo: {
      readonly bark: MeshBasicNodeMaterial;
      readonly foliage: MeshBasicNodeMaterial;
    };
    readonly normal: {
      readonly bark: MeshBasicNodeMaterial;
      readonly foliage: MeshBasicNodeMaterial;
    };
  };
  /** Gives the bark its texture set (the shaders recompile once). */
  setBark(set: LoadedTextureSet): void;
  readonly textured: boolean;
  dispose(): void;
};

export function createTreeMaterials(
  species: TreeSpecies,
  atlas: Texture,
  atlasPx: readonly [number, number],
  alphaCutoff: number,
  wind: WindUniforms,
  lods: LodUniforms,
  /** The weather's wetness (P7.5): wet bark darkens and shines; leaves darken. */
  wetness: Node<'float'>,
): TreeMaterials {
  const wet = WETNESS_TUNING.materials;
  const bands: readonly ['lod0', 'lod1'] = ['lod0', 'lod1'];
  const sway = attribute('sway', 'float');
  const bark = bands.map((band) => {
    const m = new MeshStandardNodeMaterial();
    m.name = `bark ${band}`;
    m.metalness = 0;
    m.positionNode = placed(species, wind, sway);
    m.maskNode = lodMask(band, lods, perInstance().distance);
    return m;
  }) as unknown as readonly [MeshStandardNodeMaterial, MeshStandardNodeMaterial];
  const leaves = foliageSurface(species, atlas, atlasPx);
  const foliageMask = (band: 'lod0' | 'lod1') =>
    leaves.alpha.greaterThan(alphaCutoff).and(lodMask(band, lods, perInstance().distance));
  const foliageDepth = bands.map((band) => {
    const m = depthPrepass(`foliage depth ${band}`);
    m.positionNode = placed(species, wind, sway);
    m.maskNode = foliageMask(band);
    return m;
  }) as unknown as readonly [MeshBasicNodeMaterial, MeshBasicNodeMaterial];
  const foliage = bands.map((band) => {
    const m = new MeshStandardNodeMaterial();
    m.name = `foliage ${band}`;
    m.side = DoubleSide;
    m.metalness = 0;
    // The prepass wrote the front layer's depth: test against it, don't write.
    m.depthWrite = false;
    m.positionNode = placed(species, wind, sway);
    // Per tree a touch lighter or darker, so a stand isn't one colour.
    const vary = perInstance().phase.mul(0.3).add(0.85);
    m.colorNode = vec4(leaves.color.mul(vary), 1);
    m.roughnessNode = float(1);
    // The card's rounded normal, turned with the tree, on both faces (no back-face flip).
    m.normalNode = placeNormal().view;
    m.maskNode = foliageMask(band);
    wetMaterial(m, { wetness, ...wet.foliage });
    return m;
  }) as unknown as readonly [MeshStandardNodeMaterial, MeshStandardNodeMaterial];

  // The bake: unlit colour with coverage in alpha; normals in the bake camera's view space.
  const bakeAlbedoBark = new MeshBasicNodeMaterial();
  bakeAlbedoBark.name = 'bark bake';
  const bakeAlbedoFoliage = new MeshBasicNodeMaterial();
  bakeAlbedoFoliage.name = 'foliage bake';
  bakeAlbedoFoliage.side = DoubleSide;
  bakeAlbedoFoliage.colorNode = vec4(leaves.color, 1);
  bakeAlbedoFoliage.maskNode = texture(atlas, uv()).a.greaterThan(alphaCutoff);
  const viewNormal = cameraViewMatrix.mul(vec4(normalGeometry, 0)).xyz.normalize();
  const encode = (n: Node<'vec3'>) => vec4(n.mul(0.5).add(0.5), 1);
  const bakeNormalBark = new MeshBasicNodeMaterial();
  bakeNormalBark.name = 'bark normal bake';
  bakeNormalBark.colorNode = encode(viewNormal);
  const bakeNormalFoliage = new MeshBasicNodeMaterial();
  bakeNormalFoliage.name = 'foliage normal bake';
  bakeNormalFoliage.side = DoubleSide;
  bakeNormalFoliage.colorNode = encode(viewNormal);
  bakeNormalFoliage.maskNode = texture(atlas, uv()).a.greaterThan(alphaCutoff);

  const showBark = (set: LoadedTextureSet | null): void => {
    const s = barkSurface(species, set);
    for (const m of bark) {
      m.colorNode = vec4(s.color, 1);
      m.roughnessNode = s.roughness;
      m.normalNode = s.normal;
      wetMaterial(m, { wetness, ...wet.bark });
    }
    // The bake has no instancing: plain bark colour (no moss: its normal needs the instance).
    const albedo = set?.maps.albedo;
    bakeAlbedoBark.colorNode = vec4(
      albedo
        ? texture(albedo, uv().div(set?.sizeM ?? 2)).rgb.mul(rgb(species.bark.tint))
        : rgb(species.bark.tint).mul(0.25),
      1,
    );
    bakeAlbedoBark.needsUpdate = true;
  };
  showBark(null);
  let textured = false;

  return {
    bark,
    foliage,
    foliageDepth,
    bake: {
      albedo: { bark: bakeAlbedoBark, foliage: bakeAlbedoFoliage },
      normal: { bark: bakeNormalBark, foliage: bakeNormalFoliage },
    },
    setBark(set) {
      showBark(set);
      textured = true;
    },
    get textured() {
      return textured;
    },
    dispose() {
      for (const m of [...bark, ...foliage, ...foliageDepth]) m.dispose();
      for (const m of [bakeAlbedoBark, bakeAlbedoFoliage, bakeNormalBark, bakeNormalFoliage]) {
        m.dispose();
      }
    },
  };
}

/** What an impostor's quad needs from its bake: one row of views per model. */
export type ImpostorAtlas = {
  readonly albedo: Texture;
  readonly normal: Texture;
  readonly views: number;
  readonly rows: number;
  /** The bake's frame: width and height (m) and its bottom (local y) at scale 1. */
  readonly widthM: number;
  readonly heightM: number;
  readonly bottomM: number;
};

/**
 * Far trees (P5.3): a quad standing on the root, turned to face the camera about the vertical
 * (`instanceA` = x, y, z, scale; `instanceB` = yaw, phase, model), showing the bake view nearest
 * the camera's bearing in the tree's own frame from its model's row, lit with the baked normals,
 * swaying gently, fading in over the LOD1 band. (A depth prepass, as for foliage, cost more than
 * it saved on these cheap quads.)
 */
export function createImpostorMaterial(
  species: TreeSpecies,
  atlas: ImpostorAtlas,
  wind: WindUniforms,
  lods: LodUniforms,
  wetness: Node<'float'>,
): MeshStandardNodeMaterial {
  const t = perInstance();
  const toCamera = vec3(cameraPosition.x.sub(t.root.x), float(0), cameraPosition.z.sub(t.root.z));
  const forward = toCamera.normalize();
  const right = vec3(forward.z, float(0), forward.x.negate());
  const corner = positionGeometry;
  const height = corner.y.mul(atlas.heightM).add(atlas.bottomM);
  const world = t.root
    .add(right.mul(corner.x.mul(atlas.widthM).mul(t.scale)))
    .add(vec3(0, height.mul(t.scale), 0));
  const h = corner.y;
  const position = world.add(
    windSway(wind, {
      root: t.root.xz,
      phase: t.phase,
      bend: h.mul(h),
      amplitudeM: species.sway.amplitudeM,
      swayHz: species.sway.swayHz,
    }),
  );
  const material = new MeshStandardNodeMaterial();
  material.name = 'tree impostor';
  material.metalness = 0;
  material.positionNode = position;
  // The camera's bearing in the tree's frame picks the view (view i was baked from bearing i/n).
  const lx = forward.x.mul(t.yaw.cos()).sub(forward.z.mul(t.yaw.sin()));
  const lz = forward.x.mul(t.yaw.sin()).add(forward.z.mul(t.yaw.cos()));
  const bearing = lx.atan(lz);
  const step = (Math.PI * 2) / atlas.views;
  const view = bearing.div(step).round().mod(atlas.views).add(atlas.views).mod(atlas.views);
  const tile = vec2(view.add(uv().x).div(atlas.views), t.extra.x.add(uv().y).div(atlas.rows));
  const albedo = texture(atlas.albedo, tile);
  // Baked normals face the bake camera's hemisphere; keep them there (filtered edges can tip).
  const raw = texture(atlas.normal, tile).xyz.mul(2).sub(1);
  const encoded = vec3(raw.x, raw.y, raw.z.max(0.25));
  const normalWorldNode = right
    .mul(encoded.x)
    .add(vec3(0, encoded.y, 0))
    .add(forward.mul(encoded.z))
    .normalize();
  material.colorNode = vec4(albedo.rgb, 1);
  material.roughnessNode = float(1);
  material.normalNode = cameraViewMatrix.mul(vec4(normalWorldNode, 0)).xyz.normalize();
  wetMaterial(material, { wetness, ...WETNESS_TUNING.materials.foliage });
  material.maskNode = albedo.a.greaterThan(0.5).and(lodMask('impostor', lods, t.distance));
  return material;
}
