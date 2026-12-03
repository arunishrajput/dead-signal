import type { PoiPrefab } from '@content/schemas/prefab.schema';
import type { BuildingsTuning } from '@content/tuning/buildings';
import type { LoadedModel } from '@engine/assets';
import { boundingSphereFromBox } from '@engine/render/bounds';
import { wetMaterial } from '@engine/render/tsl/wetness';
import type { PlacedCollider } from '@game/buildings/kit-colliders';
import { objectFadeMask } from '@game/buildings/kit-materials';
import type { PoiBuild } from '@game/buildings/prefab-builder';
import type { PrefabProp } from '@game/buildings/prefab-expand';
import { attribute, float, uniform, vec4 } from 'three/tsl';
import type { Material, Node, UniformNode } from 'three/webgpu';
import {
  Box3,
  BufferAttribute,
  BufferGeometry,
  Matrix3,
  MeshBasicNodeMaterial,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { bakeLod } from './prop-models';

/**
 * A POI's props drawn merged (P10.3, ARCHITECTURE §10.4): P10.7's props are one mesh per material
 * (named `wood`, `rope`, `paint`, `metal`…), coloured by a `COLOR_0` vertex attribute times the
 * material's factors. Each distinct model is loaded once and baked to float geometry; every placed
 * prop's meshes are transformed into world space and concatenated by material name, separately
 * for exterior props (shown with the shell, wet) and interior ones (near only, faded, dry): about
 * one draw call per material per POI. The vertex colour carries the base colour factor, so props
 * that share a material name but not a colour still merge; roughness and metalness come from the
 * first model with that name (P10.7's materials share them). Also: each prop's collider from its
 * model's bounds, replacing P10.2's placeholder cube where the prefab gives no box.
 */

export type V3 = readonly [number, number, number];

/** A prop material's factors from its glb (linear colour). */
export type PropLook = {
  readonly color: V3;
  readonly opacity: number;
  readonly roughness: number;
  readonly metalness: number;
};

/** One mesh of a prop model, in the model's frame, as flat arrays. */
export type PropPart = {
  /** The material's name: what it merges by. */
  readonly name: string;
  readonly position: Float32Array;
  readonly normal: Float32Array;
  /** Linear rgb per vertex (the glb's `COLOR_0`), or null: white. */
  readonly color: Float32Array | null;
  readonly index: ArrayLike<number> | null;
  readonly look: PropLook;
};

/** A prop model baked once: its parts and its bounds (model frame, LOD 0). */
export type BakedProp = {
  readonly parts: readonly PropPart[];
  /** Null for a model with no geometry. */
  readonly box: { readonly center: V3; readonly half: V3 } | null;
};

export type PropLayer = 'exterior' | 'interior';

/** One merged mesh: every placed part of one material name in one layer. */
export type MergedPropMesh = {
  readonly name: string;
  readonly layer: PropLayer;
  readonly geometry: BufferGeometry;
  readonly triangles: number;
};

export type MergedProps = {
  readonly meshes: readonly MergedPropMesh[];
  /** By material name: the first model's factors. */
  readonly looks: ReadonlyMap<string, PropLook>;
  /** Props whose model isn't there (failed to load): not drawn. */
  readonly missing: number;
  readonly triangles: number;
  /** CPU-side bytes of the merged geometry (≈ its GPU buffers). */
  readonly bytes: number;
};

/** The material's factors, read from a glb's (classic) standard material. */
function lookOf(material: Material): PropLook {
  if (material instanceof MeshStandardMaterial) {
    const c = material.color;
    return {
      color: [c.r, c.g, c.b],
      opacity: material.opacity,
      roughness: material.roughness,
      metalness: material.metalness,
    };
  }
  return { color: [1, 1, 1], opacity: 1, roughness: 0.8, metalness: 0 };
}

/** Bakes a loaded prop model (its LOD 0) into parts by material, with its bounds. */
export function bakePropModel(model: Pick<LoadedModel, 'scene' | 'lods'>): BakedProp {
  const level = model.lods[0] ?? model.scene;
  const box = new Box3();
  const parts: PropPart[] = [];
  for (const baked of bakeLod(level)) {
    const g = baked.geometry;
    const position = g.getAttribute('position');
    const normal = g.getAttribute('normal');
    const color = g.getAttribute('color');
    if (g.boundingBox) box.union(g.boundingBox);
    let rgb: Float32Array | null = null;
    if (color) {
      rgb = new Float32Array(color.count * 3);
      for (let i = 0; i < color.count; i++) {
        rgb[i * 3] = color.getX(i);
        rgb[i * 3 + 1] = color.getY(i);
        rgb[i * 3 + 2] = color.getZ(i);
      }
    }
    const index = g.getIndex();
    parts.push({
      name: baked.material.name || 'default',
      position: position.array as Float32Array, // bakeLod writes float arrays
      normal: normal.array as Float32Array,
      color: rgb,
      index: index ? index.array : null,
      look: lookOf(baked.material),
    });
    g.dispose();
  }
  if (box.isEmpty()) return { parts, box: null };
  const c = box.getCenter(new Vector3());
  const h = box.getSize(new Vector3()).multiplyScalar(0.5);
  return { parts, box: { center: [c.x, c.y, c.z], half: [h.x, h.y, h.z] } };
}

/**
 * Loads prop models through the asset system (one ref each, released by `release`), baking each
 * as it arrives. `settled` turns true once every id has loaded or failed.
 */
export type PropModelLoad = {
  readonly models: ReadonlyMap<string, BakedProp>;
  readonly settled: boolean;
  readonly failed: readonly string[];
  /** Releases what loaded; anything arriving later is released at once. */
  release(): void;
};

export function loadPropModels(
  ids: readonly string[],
  acquire: (id: string) => Promise<LoadedModel>,
  release: (id: string) => void,
  onError: (id: string, error: unknown) => void,
): PropModelLoad {
  const models = new Map<string, BakedProp>();
  const failed: string[] = [];
  const held: string[] = [];
  let pending = ids.length;
  let released = false;
  for (const id of ids) {
    acquire(id).then(
      (model) => {
        pending--;
        if (released) {
          release(id);
          return;
        }
        held.push(id);
        models.set(id, bakePropModel(model));
      },
      (error: unknown) => {
        pending--;
        failed.push(id);
        if (!released) onError(id, error);
      },
    );
  }
  return {
    models,
    get settled() {
      return pending === 0;
    },
    failed,
    release() {
      if (released) return;
      released = true;
      for (const id of held) release(id);
      held.length = 0;
    },
  };
}

type Placement = { readonly part: PropPart; readonly prop: PrefabProp };

const _p = new Vector3();
const _n = new Vector3();

/**
 * One merged geometry from placed parts (world space; colours × each part's factor), yielding
 * after every `verticesPerStep` vertices and before each bounds pass: a single large model (the
 * mandir's peepal) took up to 3 ms in one go, over streaming's 2 ms cap by itself (P10.8).
 */
function* mergeGroup(
  placements: readonly Placement[],
  verticesPerStep: number,
): Generator<void, BufferGeometry, void> {
  let vertices = 0;
  let indices = 0;
  for (const { part } of placements) {
    const count = part.position.length / 3;
    vertices += count;
    indices += part.index ? part.index.length : count;
  }
  const position = new Float32Array(vertices * 3);
  const normal = new Float32Array(vertices * 3);
  const color = new Float32Array(vertices * 3);
  const index = vertices > 65535 ? new Uint32Array(indices) : new Uint16Array(indices);
  // Not module scope: a job can pause anywhere in this loop.
  const normalMatrix = new Matrix3();
  let v = 0;
  let k = 0;
  let sinceStep = 0;
  for (const { part, prop } of placements) {
    const m = prop.matrix;
    normalMatrix.getNormalMatrix(m);
    const count = part.position.length / 3;
    const [fr, fg, fb] = part.look.color;
    for (let i = 0; i < count; i++) {
      if (++sinceStep > verticesPerStep) {
        sinceStep = 0;
        yield;
      }
      const o = (v + i) * 3;
      _p.fromArray(part.position, i * 3).applyMatrix4(m);
      position[o] = _p.x;
      position[o + 1] = _p.y;
      position[o + 2] = _p.z;
      _n.fromArray(part.normal, i * 3)
        .applyMatrix3(normalMatrix)
        .normalize();
      normal[o] = _n.x;
      normal[o + 1] = _n.y;
      normal[o + 2] = _n.z;
      const c = part.color;
      color[o] = (c ? (c[i * 3] ?? 1) : 1) * fr;
      color[o + 1] = (c ? (c[i * 3 + 1] ?? 1) : 1) * fg;
      color[o + 2] = (c ? (c[i * 3 + 2] ?? 1) : 1) * fb;
    }
    if (part.index) {
      for (let i = 0; i < part.index.length; i++) index[k + i] = (part.index[i] ?? 0) + v;
      k += part.index.length;
    } else {
      for (let i = 0; i < count; i++) index[k + i] = v + i;
      k += count;
    }
    v += count;
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(position, 3));
  geometry.setAttribute('normal', new BufferAttribute(normal, 3));
  geometry.setAttribute('color', new BufferAttribute(color, 3));
  geometry.setIndex(new BufferAttribute(index, 1));
  yield;
  geometry.computeBoundingBox();
  boundingSphereFromBox(geometry);
  return geometry;
}

const bytesOf = (g: BufferGeometry): number => {
  let n = g.getIndex()?.array.byteLength ?? 0;
  for (const a of Object.values(g.attributes)) n += a.array.byteLength;
  return n;
};

/**
 * Merges a POI's placed props by layer and material name, a few steps per merged mesh
 * (`verticesPerStep`; time-sliced like the build: `runSliced`). Props whose model is missing are
 * skipped and counted.
 */
export function* mergePoiProps(
  props: readonly PrefabProp[],
  models: ReadonlyMap<string, BakedProp>,
  verticesPerStep = Number.POSITIVE_INFINITY,
): Generator<void, MergedProps, void> {
  const groups = new Map<string, { name: string; layer: PropLayer; list: Placement[] }>();
  const looks = new Map<string, PropLook>();
  let missing = 0;
  for (const prop of props) {
    const model = models.get(prop.asset);
    if (!model) {
      missing++;
      continue;
    }
    const layer: PropLayer = prop.interior ? 'interior' : 'exterior';
    for (const part of model.parts) {
      const key = `${layer}:${part.name}`;
      let group = groups.get(key);
      if (!group) {
        group = { name: part.name, layer, list: [] };
        groups.set(key, group);
      }
      group.list.push({ part, prop });
      if (!looks.has(part.name)) looks.set(part.name, part.look);
    }
  }
  const meshes: MergedPropMesh[] = [];
  let triangles = 0;
  let bytes = 0;
  for (const group of groups.values()) {
    yield;
    const geometry = yield* mergeGroup(group.list, verticesPerStep);
    const t = (geometry.getIndex()?.count ?? 0) / 3;
    triangles += t;
    bytes += bytesOf(geometry);
    meshes.push({ name: group.name, layer: group.layer, geometry, triangles: t });
  }
  return { meshes, looks, missing, triangles, bytes };
}

export function disposeMergedProps(merged: MergedProps): void {
  for (const m of merged.meshes) m.geometry.dispose();
}

const _s = new Vector3();
const _q = new Quaternion();
const _t = new Vector3();

/**
 * The build's colliders with each boxed prop's placeholder (P10.2's cube on the floor) replaced
 * by its model's bounds × its matrix, unless the prefab gave the prop its own box or the model
 * isn't there. The builder lists the props' boxes, in prop order, after every piece's and before
 * the prefab's extra boxes (`prefab-builder.ts`, `expandPrefab`).
 */
export function withPropBounds(
  build: Pick<PoiBuild, 'colliders' | 'props'>,
  prefab: Pick<PoiPrefab, 'props' | 'colliders'>,
  models: ReadonlyMap<string, BakedProp>,
): PlacedCollider[] {
  const out = [...build.colliders];
  const boxed = prefab.props.filter((p) => p.collider === 'box').length;
  let at = out.length - prefab.colliders.length - boxed;
  prefab.props.forEach((p, i) => {
    if (p.collider !== 'box') return;
    const slot = at++;
    const placed = build.props[i];
    const model = placed ? models.get(placed.asset) : undefined;
    const previous = out[slot];
    if (p.box || !placed || !model?.box || !previous) return;
    placed.matrix.decompose(_t, _q, _s);
    const { center, half } = model.box;
    _p.set(center[0], center[1], center[2]).applyMatrix4(placed.matrix);
    out[slot] = {
      center: [_p.x, _p.y, _p.z],
      half: [half[0] * _s.x, half[1] * _s.y, half[2] * _s.z],
      rotation: [_q.x, _q.y, _q.z, _q.w],
      surface: previous.surface,
    };
  });
  return out;
}

/** Glass and flames cast no shadows (a lantern shines through its chimney); stand-ins match. */
export function propCastsShadow(name: string): boolean {
  return name !== 'glass' && name !== 'flame';
}

export type PropMaterialOptions = {
  /** The material name (`wood`, `glass`, `flame`…). */
  readonly name: string;
  readonly look: PropLook;
  readonly tuning: BuildingsTuning['props'];
  /**
   * The weather's wetness (P7.5), × each mesh's `userData.wet` (1 outdoors, the default; 0 for
   * interior props, which stay dry); null keeps every mesh dry.
   */
  readonly wetness: UniformNode<'float', number> | null;
  /** Flames glow by their colour × this (shared) × their mesh's `userData.flame` (P10.5). */
  readonly flame: UniformNode<'float', number>;
};

/** TSL: a mesh's `userData[key]` (default 1), per object (`wet`: the exterior/interior split). */
function objectValue(key: 'wet' | 'flame'): Node<'float'> {
  return uniform(1).onObjectUpdate(({ object }) => {
    const value: unknown = object?.userData[key];
    return typeof value === 'number' ? value : 1;
  });
}

/**
 * The material of the merged prop meshes of one material name, exterior and interior alike (one
 * shader per name to compile at load): the vertex colour (the glb's `COLOR_0` × its base colour
 * factor, baked by `mergePoiProps`) with the glb's roughness and metalness; wet by the tuning's
 * porosity × the mesh's `userData.wet`; dissolving by its `userData.fade` (`objectFadeMask`:
 * interior props fade in near, exterior ones keep 1). `glass` is see-through (the glb's opacity,
 * no depth writes, dry); `flame` is unlit and glows (an HDR colour, blooms) × the mesh's
 * `userData.flame` (default 1: its POI's lantern or oil lamp level, P10.5).
 */
export function createPropMaterial(
  o: PropMaterialOptions,
): MeshStandardNodeMaterial | MeshBasicNodeMaterial {
  const color = attribute('color', 'vec3');
  if (o.name === 'flame') {
    const m = new MeshBasicNodeMaterial();
    m.name = 'prop:flame';
    m.colorNode = vec4(color.mul(o.flame).mul(objectValue('flame')), 1);
    m.maskNode = objectFadeMask();
    return m;
  }
  const m = new MeshStandardNodeMaterial();
  m.name = `prop:${o.name}`;
  m.colorNode = vec4(color, 1);
  m.roughness = o.look.roughness;
  m.metalness = o.look.metalness;
  m.maskNode = objectFadeMask();
  if (o.name === 'glass') {
    m.transparent = true;
    m.depthWrite = false;
    m.opacityNode = float(o.look.opacity * o.tuning.glass.opacity);
    return m;
  }
  if (o.wetness) {
    const wet = o.tuning.materials[o.name] ?? o.tuning.fallback;
    wetMaterial(m, {
      wetness: o.wetness.mul(objectValue('wet')),
      porosity: wet.porosity,
      ...(wet.film === undefined ? {} : { film: wet.film }),
    });
  }
  return m;
}
