/**
 * PBR texture sets as TSL nodes (ARCHITECTURE §9.1). Tiling and the KTX2 orientation fix live in
 * the node graph, so the textures (shared through the asset cache) are never mutated.
 */
import type { LoadedTextureSet } from '@engine/assets';
import { normalMap, texture, uv, vec2 } from 'three/tsl';
import type { Node } from 'three/webgpu';
import { MeshStandardNodeMaterial } from 'three/webgpu';

export type TextureSetOptions = {
  /** Tiles per UV unit, per axis. */
  readonly repeat?: number | readonly [number, number];
  /**
   * KTX2 images are stored top row first and can't be flipped on upload, so geometry with
   * three's bottom-left UV origin (ours, procedural) samples them upside down; glTF models use
   * the KTX2 convention and pass `false`.
   */
  readonly flipV?: boolean;
  /** UVs to start from (default: the mesh's first UV set). */
  readonly uvNode?: Node<'vec2'>;
};

export type TextureSetNodes = {
  readonly color?: Node<'vec4'>;
  readonly normal?: ReturnType<typeof normalMap>;
  readonly ao?: Node<'float'>;
  readonly roughness?: Node<'float'>;
  readonly metalness?: Node<'float'>;
};

/** Sampling nodes for every map in the set; ORM splits into AO (R), roughness (G), metal (B). */
export function textureSetNodes(
  set: LoadedTextureSet,
  options: TextureSetOptions = {},
): TextureSetNodes {
  const r = options.repeat ?? 1;
  const [rx, ry] = typeof r === 'number' ? [r, r] : r;
  const base = options.uvNode ?? uv();
  const oriented = (options.flipV ?? true) ? vec2(base.x, base.y.oneMinus()) : base;
  const uvs = oriented.mul(vec2(rx, ry));
  const { albedo, normal, orm } = set.maps;
  const ormSample = orm ? texture(orm, uvs) : undefined;
  return {
    ...(albedo ? { color: texture(albedo, uvs) } : {}),
    ...(normal ? { normal: normalMap(texture(normal, uvs)) } : {}),
    ...(ormSample ? { ao: ormSample.r, roughness: ormSample.g, metalness: ormSample.b } : {}),
  };
}

/** A standard node material showing the set. The caller owns (and disposes) the material. */
export function createTextureSetMaterial(
  set: LoadedTextureSet,
  options: TextureSetOptions = {},
): MeshStandardNodeMaterial {
  const nodes = textureSetNodes(set, options);
  const material = new MeshStandardNodeMaterial();
  if (nodes.color) material.colorNode = nodes.color;
  if (nodes.normal) material.normalNode = nodes.normal;
  if (nodes.ao) material.aoNode = nodes.ao;
  if (nodes.roughness) material.roughnessNode = nodes.roughness;
  if (nodes.metalness) material.metalnessNode = nodes.metalness;
  return material;
}
