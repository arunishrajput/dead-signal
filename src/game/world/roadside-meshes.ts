import type { MilestoneTuning } from '@content/tuning/roads';
import type { RoadsideTuning } from '@content/tuning/roadside';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import type { LoadedModel } from '@engine/assets';
import { instantiateModel } from '@engine/assets';
import type { ProfilePoint } from '@engine/procgen';
import { extrudeAlong, sagPoints, tubeAlong } from '@engine/procgen';
import { noiseTex } from '@engine/render/tsl/noise-texture';
import { rgb } from '@engine/render/tsl/weathering';
import { standardNodeMaterial, wetMaterial } from '@engine/render/tsl/wetness';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  attribute,
  cameraPosition,
  cameraViewMatrix,
  float,
  max,
  mix,
  positionGeometry,
  positionWorld,
  smoothstep,
  texture,
  uv,
  vec4,
} from 'three/tsl';
import type { Material, Node, Object3D } from 'three/webgpu';
import {
  Box3,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  MeshStandardNodeMaterial,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { bakeLod } from './prop-models';
import type { RoadsidePlan } from './roadside';
import type { AtlasCell, SignAtlas } from './sign-atlas';

export type RoadsideMeshes = {
  readonly group: Group;
  readonly counts: {
    readonly poles: number;
    readonly spans: number;
    readonly barrierM: number;
    readonly signs: number;
    readonly plaques: number;
    readonly vehicles: number;
  };
  /** Each vehicle's box in its own frame (colliders), by placement index. */
  readonly vehicleBoxes: readonly Box3[];
  dispose(): void;
};

export type RoadsideMeshOptions = {
  readonly plan: RoadsidePlan;
  readonly tuning: RoadsideTuning;
  readonly milestones: MilestoneTuning;
  readonly pole: LoadedModel | null;
  readonly vehicles: ReadonlyMap<string, LoadedModel>;
  readonly atlas: SignAtlas;
  /** The weather's wetness (P7.5): everything out here gets wet. */
  readonly wetness: Node<'float'>;
};

const _m = new Matrix4();
const _q = new Quaternion();
const _tilt = new Quaternion();
const _p = new Vector3();
const _s = new Vector3(1, 1, 1);
const _up = new Vector3(0, 1, 0);
const _n = new Vector3();
const _x = new Vector3(1, 0, 0);
/** Milestones stand this far into the ground (road-meshes.ts). */
const STONE_SINK_M = 0.04;
/** A kilometre stone's painted face: size and centre height above the stone's foot. */
const PLAQUE = { widthM: 0.44, heightM: 0.36, centerM: 0.27 } as const;
/** Barrier posts sit this far behind the rail's back. */
const POST_BEHIND_M = 0.04;

/**
 * The roadside's meshes (P5.7): the pole model instanced at every pole (one draw per material);
 * every wire in one mesh whose shader keeps far wires about a pixel wide (`minAngle`), so they
 * thin out instead of shimmering away; the W-beam rails of every barrier extruded into one mesh,
 * their posts instanced; every sign board, post and kilometre-stone face in one mesh over the
 * sign atlas; the vehicles placed and tilted to the ground. Mostly a handful of draws.
 */
export function createRoadsideMeshes(o: RoadsideMeshOptions): RoadsideMeshes {
  const { plan, tuning } = o;
  const group = new Group();
  group.name = 'roadside';
  const disposables: { dispose(): void }[] = [];
  const wet = WETNESS_TUNING.materials;
  // glTF materials are shared through the asset cache: wet copies, one per source material.
  const wetCopies = new Map<Material, Material>();
  const wetCopy = (source: Material, kind: { readonly porosity: number }): Material => {
    if (!(source instanceof MeshStandardMaterial)) return source;
    let copy = wetCopies.get(source);
    if (!copy) {
      const m = standardNodeMaterial(source);
      wetMaterial(m, { wetness: o.wetness, ...kind });
      wetCopies.set(source, m);
      disposables.push(m);
      copy = m;
    }
    return copy;
  };

  // Poles (creosoted wood and steel fittings).
  if (o.pole?.lods[0] && plan.poles.length > 0) {
    for (const part of bakeLod(o.pole.lods[0])) {
      disposables.push(part.geometry);
      const mesh = new InstancedMesh(
        part.geometry,
        wetCopy(part.material, wet.wood),
        plan.poles.length,
      );
      plan.poles.forEach((pole, i) => {
        _q.setFromAxisAngle(_up, pole.yaw);
        _p.set(pole.x, pole.y, pole.z);
        mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
      });
      mesh.computeBoundingSphere();
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.name = 'poles';
      group.add(mesh);
    }
  }

  // Wires.
  if (plan.spans.length > 0) {
    const w = tuning.wires;
    const tubes = plan.spans.map((span) =>
      tubeAlong(sagPoints(span.a, span.b, span.sagM, w.segments), 3),
    );
    const geometry = concat(
      tubes.map((t) => ({ attrs: { position: t.centers, offset: t.offsets }, index: t.indices })),
      { position: 3, offset: 3 },
    );
    disposables.push(geometry);
    const offset = attribute('offset', 'vec3');
    const distance = cameraPosition.distance(positionGeometry);
    const material = new MeshStandardNodeMaterial();
    material.name = 'wires';
    material.positionNode = positionGeometry.add(
      offset.mul(max(float(w.radiusM), distance.mul(w.minAngle))),
    );
    material.normalNode = cameraViewMatrix.mul(vec4(offset, 0)).xyz.normalize();
    material.colorNode = vec4(rgb(w.color), 1);
    material.roughnessNode = float(0.55);
    material.metalnessNode = float(0.4);
    wetMaterial(material, { wetness: o.wetness, ...wet.metal });
    disposables.push(material);
    const mesh = new Mesh(geometry, material);
    mesh.name = 'wires';
    group.add(mesh);
  }

  // Crash barriers: W-beam rails and their posts.
  let barrierM = 0;
  const b = tuning.barriers;
  if (plan.barriers.length > 0) {
    const s = b.rail.sizeM / 2;
    const d = b.rail.depthM;
    const front = -(POST_BEHIND_M + b.post.widthM / 2);
    // The W, walked bottom to top (normals face the road, −out), in front of the posts.
    const profile: ProfilePoint[] = [
      [0, -s],
      [-d, -s * 0.62],
      [-d, -s * 0.3],
      [-d * 0.35, 0],
      [-d, s * 0.3],
      [-d, s * 0.62],
      [0, s],
    ].map(([out, up]) => [(out ?? 0) + front, (up ?? 0) + b.rail.heightM] as const);
    const rails = plan.barriers.map((run) => {
      const n = run.points.length / 3;
      for (let i = 1; i < n; i++) {
        barrierM += Math.hypot(
          (run.points[i * 3] ?? 0) - (run.points[(i - 1) * 3] ?? 0),
          (run.points[i * 3 + 2] ?? 0) - (run.points[(i - 1) * 3 + 2] ?? 0),
        );
      }
      return extrudeAlong(run.points, run.outs, profile);
    });
    const railGeometry = concat(
      rails.map((r) => ({
        attrs: { position: r.positions, normal: r.normals, uv: r.uvs },
        index: r.indices,
      })),
      { position: 3, normal: 3, uv: 2 },
    );
    disposables.push(railGeometry);
    const steel = barrierMaterial(b);
    wetMaterial(steel, { wetness: o.wetness, ...wet.metal });
    disposables.push(steel);
    const rail = new Mesh(railGeometry, steel);
    rail.name = 'barrier rails';
    rail.castShadow = true;
    rail.receiveShadow = true;
    group.add(rail);
    const postCount = plan.barriers.reduce((n, run) => n + run.points.length / 3, 0);
    const postGeometry = new BoxGeometry(b.post.widthM, b.post.heightM, 0.08);
    disposables.push(postGeometry);
    const posts = new InstancedMesh(postGeometry, steel, postCount);
    let i = 0;
    for (const run of plan.barriers) {
      for (let k = 0; k < run.points.length / 3; k++) {
        const ox = run.outs[k * 2] ?? 0;
        const oz = run.outs[k * 2 + 1] ?? 0;
        _q.setFromAxisAngle(_up, Math.atan2(ox, oz));
        _p.set(
          (run.points[k * 3] ?? 0) + ox * 0.02,
          (run.points[k * 3 + 1] ?? 0) + b.post.heightM / 2 - 0.06,
          (run.points[k * 3 + 2] ?? 0) + oz * 0.02,
        );
        posts.setMatrixAt(i++, _m.compose(_p, _q, _s));
      }
    }
    posts.computeBoundingSphere();
    posts.castShadow = true;
    posts.receiveShadow = true;
    posts.name = 'barrier posts';
    group.add(posts);
  }

  // Signs, their posts and the kilometre stones' faces, over the atlas.
  const boards: BufferGeometry[] = [];
  const { atlas } = o;
  const depth = tuning.signs.boardDepthM;
  const postW = tuning.signs.post.widthM;
  for (const sign of plan.signs) {
    const cell = atlas.cells.get(sign.def.id);
    if (!cell) continue;
    const [w, h] = sign.def.sizeM;
    const place = _m.compose(
      _p.set(sign.x, sign.y, sign.z),
      _q.setFromAxisAngle(_up, sign.yaw),
      _s,
    );
    const lean = new Matrix4().makeRotationAxis(_x, (-sign.def.leanDeg * Math.PI) / 180);
    const board = boxWithFace(w, h, depth, cell, atlas.back);
    board.applyMatrix4(new Matrix4().makeTranslation(0, sign.def.liftM + h / 2, 0));
    board.applyMatrix4(lean);
    board.applyMatrix4(place);
    boards.push(board);
    const postXs =
      sign.def.posts === 2 ? [-w / 2 + 0.2, w / 2 - 0.2] : sign.def.posts === 1 ? [0] : [];
    for (const px of postXs) {
      const tall = sign.def.liftM + h;
      const post = boxWithFace(postW, tall, postW, atlas.back, atlas.back);
      post.applyMatrix4(new Matrix4().makeTranslation(px, tall / 2, -depth / 2 - postW / 2));
      post.applyMatrix4(place);
      boards.push(post);
    }
  }
  const stoneDepth = o.milestones.km.depthM;
  for (const [i, plaque] of plan.plaques.entries()) {
    const cell = atlas.cells.get(`plaque:${i}`);
    if (!cell) continue;
    const face = new PlaneGeometry(PLAQUE.widthM, PLAQUE.heightM);
    setUvs(face, () => cell);
    face.applyMatrix4(
      new Matrix4().makeTranslation(0, PLAQUE.centerM - STONE_SINK_M, stoneDepth / 2 + 0.004),
    );
    face.applyMatrix4(
      _m.compose(_p.set(plaque.x, plaque.y, plaque.z), _q.setFromAxisAngle(_up, plaque.yaw), _s),
    );
    boards.push(face);
  }
  if (boards.length > 0) {
    const geometry = mergeGeometries(boards.map((g) => g.toNonIndexed()));
    for (const g of boards) g.dispose();
    if (geometry) {
      disposables.push(geometry);
      const material = new MeshStandardNodeMaterial();
      material.name = 'signs';
      material.colorNode = texture(atlas.texture, uv());
      material.roughnessNode = float(0.72);
      material.metalnessNode = float(0.15);
      wetMaterial(material, { wetness: o.wetness, ...wet.paint });
      disposables.push(material);
      const mesh = new Mesh(geometry, material);
      mesh.name = 'signs';
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      group.add(mesh);
    }
  }

  // Vehicles.
  const vehicleBoxes: Box3[] = [];
  for (const v of plan.vehicles) {
    const model = o.vehicles.get(v.def.asset);
    const box = new Box3();
    vehicleBoxes.push(box);
    if (!model) continue;
    const object = instantiateModel(model);
    box.setFromObject(object);
    placeOnGround(object, v);
    object.traverse((child: Object3D) => {
      if (child instanceof Mesh) {
        child.castShadow = true;
        child.receiveShadow = true;
        child.material = Array.isArray(child.material)
          ? child.material.map((m: Material) => wetCopy(m, wet.paint))
          : wetCopy(child.material, wet.paint);
      }
    });
    object.name = v.def.id;
    group.add(object);
  }

  return {
    group,
    counts: {
      poles: plan.poles.length,
      spans: plan.spans.length,
      barrierM: Math.round(barrierM),
      signs: plan.signs.length,
      plaques: plan.plaques.length,
      vehicles: plan.vehicles.filter((v) => o.vehicles.has(v.def.asset)).length,
    },
    vehicleBoxes,
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}

/** Turns an object by its yaw, then tilts it onto the ground's normal, at its foot. */
export function placeOnGround(
  object: Object3D,
  at: { x: number; y: number; z: number; yaw: number; nx: number; nz: number },
): void {
  const ny = Math.sqrt(Math.max(0, 1 - at.nx * at.nx - at.nz * at.nz));
  _tilt.setFromUnitVectors(_up, _n.set(at.nx, ny, at.nz));
  object.quaternion.copy(_tilt).multiply(_q.setFromAxisAngle(_up, at.yaw));
  object.position.set(at.x, at.y, at.z);
  object.updateMatrixWorld(true);
}

/** Galvanised steel gone dull, rusting in patches and along the lower edges. */
function barrierMaterial(b: RoadsideTuning['barriers']): MeshStandardNodeMaterial {
  const m = new MeshStandardNodeMaterial();
  m.name = 'barrier';
  m.side = DoubleSide;
  const n = noiseTex(positionWorld.xz, 2.5, 3);
  const low = float(1).sub(smoothstep(0.1, 0.5, positionWorld.y.fract()));
  const rust = smoothstep(0.55, 0.78, n.x.add(low.mul(0.1)));
  m.colorNode = vec4(mix(rgb(b.color), rgb(b.rust), rust).mul(n.y.mul(0.3).add(0.8)), 1);
  m.roughnessNode = mix(float(0.5), float(0.9), rust);
  m.metalnessNode = mix(float(0.65), float(0.1), rust);
  return m;
}

/** A box whose +z face shows `face` and every other face `back` (UVs into the atlas). */
function boxWithFace(w: number, h: number, d: number, face: AtlasCell, back: AtlasCell) {
  const g = new BoxGeometry(w, h, d);
  // BoxGeometry's faces come in the order +x, −x, +y, −y, +z, −z, four vertices each.
  setUvs(g, (vertex) => (Math.floor(vertex / 4) === 4 ? face : back));
  return g;
}

/** Maps each vertex's 0–1 UV into the cell `cellOf(vertex)` picks. */
function setUvs(g: BufferGeometry, cellOf: (vertex: number) => AtlasCell): void {
  const uvs = g.getAttribute('uv');
  for (let i = 0; i < uvs.count; i++) {
    const c = cellOf(i);
    uvs.setXY(i, c.u0 + uvs.getX(i) * (c.u1 - c.u0), c.v0 + uvs.getY(i) * (c.v1 - c.v0));
  }
  uvs.needsUpdate = true;
}

/** Concatenates indexed geometry pieces (float attributes) into one BufferGeometry. */
function concat(
  pieces: readonly {
    readonly attrs: Readonly<Record<string, Float32Array>>;
    readonly index: Uint32Array;
  }[],
  sizes: Readonly<Record<string, number>>,
): BufferGeometry {
  const geometry = new BufferGeometry();
  const names = Object.keys(sizes);
  const vertexCount = pieces.reduce(
    (n, p) => n + (p.attrs[names[0] ?? 'position']?.length ?? 0) / (sizes[names[0] ?? ''] ?? 3),
    0,
  );
  for (const name of names) {
    const size = sizes[name] ?? 3;
    const data = new Float32Array(vertexCount * size);
    let at = 0;
    for (const p of pieces) {
      const a = p.attrs[name];
      if (!a) continue;
      data.set(a, at);
      at += a.length;
    }
    geometry.setAttribute(name, new BufferAttribute(data, size));
  }
  const indexCount = pieces.reduce((n, p) => n + p.index.length, 0);
  const index = new Uint32Array(indexCount);
  let w = 0;
  let base = 0;
  for (const p of pieces) {
    for (let i = 0; i < p.index.length; i++) index[w++] = (p.index[i] ?? 0) + base;
    base += (p.attrs[names[0] ?? 'position']?.length ?? 0) / (sizes[names[0] ?? ''] ?? 3);
  }
  geometry.setIndex(new BufferAttribute(index, 1));
  geometry.computeBoundingSphere();
  return geometry;
}
