import type { ModelKind, PlantKind } from '@content/tuning/undergrowth';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import { perturbNormal } from '@engine/render/tsl/normal-frame';
import { windSway } from '@engine/render/tsl/sway';
import { rgb } from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import type { WindUniforms } from '@engine/render/wind';
import {
  attribute,
  float,
  fwidth,
  log2,
  max,
  mix,
  positionGeometry,
  texture,
  uv,
  vec3,
  vec4,
} from 'three/tsl';
import type { MeshBasicNodeMaterial, MeshStandardMaterial, Node, Texture } from 'three/webgpu';
import { DoubleSide, MeshStandardNodeMaterial } from 'three/webgpu';
import type { LodUniforms } from './instanced-material';
import {
  depthPrepass,
  groundUp,
  lodMask,
  perInstance,
  placeNormal,
  placeVertex,
} from './instanced-material';

/**
 * Materials for scattered undergrowth and props (P5.4), shader-instanced like the trees
 * (`instanced-material.ts`, ADR-0014): `instanceB.zw` carries the ground's normal (x, z), which
 * the kind's `align` blends into its up. Each kind fades in LOD1 over its LOD0 and out at its
 * `fadeOutM` (the LOD uniforms' `lod1M`).
 */

/** Two LODs of a plant: lit cards and their depth prepass. */
export type PlantMaterials = {
  readonly color: readonly [MeshStandardNodeMaterial, MeshStandardNodeMaterial];
  readonly depth: readonly [MeshBasicNodeMaterial, MeshBasicNodeMaterial];
  dispose(): void;
};

export function createPlantMaterials(
  kind: PlantKind,
  atlas: Texture,
  atlasPx: readonly [number, number],
  alphaCutoff: number,
  wind: WindUniforms,
  lods: LodUniforms,
  /** The weather's wetness (P7.5). */
  wetness: Node<'float'>,
): PlantMaterials {
  const up = groundUp(kind.align);
  const t = perInstance();
  const sway = attribute('sway', 'float');
  const position = placeVertex(up).add(
    windSway(wind, {
      root: t.root.xz,
      phase: t.phase,
      bend: sway,
      amplitudeM: kind.sway.amplitudeM,
      swayHz: 0.6,
      flutter: { weight: sway, amplitudeM: kind.sway.flutterM, hz: kind.sway.hz },
      flutterAt: positionGeometry,
    }),
  );
  const sample = texture(atlas, uv());
  const texel = max(fwidth(uv().x).mul(atlasPx[0]), fwidth(uv().y).mul(atlasPx[1]));
  const alpha = sample.a.mul(float(1).add(log2(texel.max(1)).mul(0.35)));
  const shade = mix(rgb(kind.foliage.dark), rgb(kind.foliage.light), sample.r);
  const bands = ['lod0', 'lod1'] as const;
  const mask = (band: 'lod0' | 'lod1') =>
    alpha.greaterThan(alphaCutoff).and(lodMask(band, lods, t.distance));
  const color = bands.map((band) => {
    const m = new MeshStandardNodeMaterial();
    m.name = `plant ${band}`;
    m.side = DoubleSide;
    m.metalness = 0;
    m.depthWrite = false;
    m.positionNode = position;
    m.colorNode = vec4(shade.mul(t.phase.mul(0.3).add(0.85)), 1);
    m.roughnessNode = float(1);
    m.normalNode = placeNormal(up).view;
    m.maskNode = mask(band);
    wetMaterial(m, { wetness, ...WETNESS_TUNING.materials.plant });
    return m;
  }) as unknown as readonly [MeshStandardNodeMaterial, MeshStandardNodeMaterial];
  const depth = bands.map((band) => {
    const m = depthPrepass(`plant depth ${band}`);
    m.positionNode = position;
    m.maskNode = mask(band);
    return m;
  }) as unknown as readonly [MeshBasicNodeMaterial, MeshBasicNodeMaterial];
  return {
    color,
    depth,
    dispose() {
      for (const m of [...color, ...depth]) m.dispose();
    },
  };
}

/**
 * A scanned model's material for one LOD band: its glTF maps (base colour, metal-roughness,
 * normal) on the instanced, ground-aligned geometry.
 */
export function createModelMaterial(
  source: MeshStandardMaterial,
  kind: ModelKind,
  band: 'lod0' | 'lod1',
  lods: LodUniforms,
  wetness: Node<'float'>,
): MeshStandardNodeMaterial {
  const up = groundUp(kind.align);
  const m = new MeshStandardNodeMaterial();
  m.name = `prop ${band}`;
  m.positionNode = placeVertex(up, kind.sinkM);
  const tint = vec3(source.color.r, source.color.g, source.color.b);
  m.colorNode = vec4(source.map ? texture(source.map, uv()).rgb.mul(tint) : tint, 1);
  const rough = source.roughnessMap ? texture(source.roughnessMap, uv()) : null;
  m.roughnessNode = rough ? rough.g.mul(source.roughness) : float(source.roughness);
  m.metalnessNode =
    rough && source.metalnessMap ? rough.b.mul(source.metalness) : float(source.metalness);
  const n = placeNormal(up);
  if (source.normalMap) {
    const sampled = texture(source.normalMap, uv()).xyz.mul(2).sub(1);
    const scaled = vec3(
      sampled.x.mul(source.normalScale.x),
      sampled.y.mul(source.normalScale.y),
      sampled.z,
    );
    m.normalNode = perturbNormal(n.view, scaled, uv());
  } else {
    m.normalNode = n.view;
  }
  let mask: Node<'bool'> = lodMask(band, lods, perInstance().distance);
  if (source.alphaTest > 0 && source.map) {
    mask = mask.and(texture(source.map, uv()).a.greaterThan(source.alphaTest));
  }
  m.maskNode = mask;
  // Scans are rock, wood and rusted metal: rock's porosity is the middle of them.
  wetMaterial(m, { wetness, ...WETNESS_TUNING.materials.rock });
  return m;
}
