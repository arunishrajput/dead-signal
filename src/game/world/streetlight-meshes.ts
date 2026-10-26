import type { StreetlightTuning } from '@content/tuning/streetlights';
import { WETNESS_TUNING } from '@content/tuning/wetness';
import type { FogUniforms } from '@engine/render/tsl/fog';
import { fogFactorNode } from '@engine/render/tsl/fog';
import { keepSceneVelocity } from '@engine/render/tsl/velocity';
import { rgb } from '@engine/render/tsl/weathering';
import { wetMaterial } from '@engine/render/tsl/wetness';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  attribute,
  cameraPosition,
  float,
  positionGeometry,
  positionWorld,
  uniform,
  uniformArray,
  vec4,
} from 'three/tsl';
import type { Camera, Node } from 'three/webgpu';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import type { StreetlightPlace } from './streetlights';

export type StreetlightMeshes = {
  readonly group: Group;
  /** Sets lamp `i`'s glow (its light's output this frame, 0–~1.3). */
  setLevel(i: number, level: number): void;
  /** Turns the halo cards to face this camera; call once a frame. */
  face(camera: Camera): void;
  dispose(): void;
};

const _m = new Matrix4();
const _q = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();
const _x = new Vector3(1, 0, 0);

/** A box `size` with its centre at `at`, its x axis along `along`, tinted `color`. */
function boxAlong(
  size: readonly [number, number, number],
  at: Vector3,
  along: Vector3,
  color: readonly [number, number, number],
): BufferGeometry {
  const g = new BoxGeometry(size[0], size[1], size[2]).toNonIndexed();
  _q.setFromUnitVectors(_x, _a.copy(along).normalize());
  g.applyMatrix4(_m.compose(at, _q, _b.set(1, 1, 1)));
  const n = g.getAttribute('position').count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) colors.set(color, i * 3);
  g.setAttribute('color', new BufferAttribute(colors, 3));
  g.deleteAttribute('uv');
  return g;
}

/** Linear RGB of a hex colour (for vertex colours). */
function linear(hex: string): [number, number, number] {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}

/**
 * The streetlights' meshes (P6.7), three draw calls for every lamp: the brackets and lamp heads
 * (one merged mesh, vertex colours), the lamps' glass (emissive by each lamp's level, from a
 * uniform array), and soft halo cards round them (additive, camera-facing), so lit lamps glow
 * without bloom and fade into the fog.
 */
export function createStreetlightMeshes(
  lamps: readonly StreetlightPlace[],
  tuning: StreetlightTuning,
  fog?: FogUniforms,
  /** The weather's wetness (P7.5): the fixtures get wet. */
  wetness?: Node<'float'>,
): StreetlightMeshes {
  const group = new Group();
  group.name = 'streetlights';
  const { bracket, head, halo } = tuning;
  const metal = linear(bracket.color);
  const housing = linear(head.color);
  const parts: BufferGeometry[] = [];
  const glass: BufferGeometry[] = [];
  const haloPositions: number[] = [];
  const haloCorners: number[] = [];
  const haloLamps: number[] = [];
  const haloIndex: number[] = [];
  lamps.forEach((lamp, i) => {
    const [px, py, pz] = lamp.pole;
    const [hx, hy, hz] = lamp.head;
    const out = new Vector3(lamp.out[0], 0, lamp.out[1]);
    // The arm: up from the pole a little, then out and up to the head.
    const foot = new Vector3(px, py + bracket.heightM, pz);
    const elbow = new Vector3(px, py + bracket.heightM + bracket.riseM * 0.6, pz).addScaledVector(
      out,
      bracket.reachM * 0.35,
    );
    const end = new Vector3(hx, hy, hz);
    const d = bracket.radiusM * 2;
    for (const [a, b] of [
      [foot, elbow],
      [elbow, end],
    ] as const) {
      const along = new Vector3().subVectors(b, a);
      const mid = new Vector3().addVectors(a, b).multiplyScalar(0.5);
      parts.push(boxAlong([along.length() + d, d, d], mid, along, metal));
    }
    // The head hangs under the arm's end, its length along the arm.
    const [w, h, l] = head.sizeM;
    const headAt = end
      .clone()
      .add(new Vector3(0, -h / 2, 0))
      .addScaledVector(out, l * 0.3);
    parts.push(boxAlong([l, h, w], headAt, out, housing));
    const glassAt = headAt.clone().add(new Vector3(0, -h / 2 - 0.01, 0));
    const g = boxAlong([l * 0.85, 0.02, w * 0.8], glassAt, out, [1, 1, 1]);
    const n = g.getAttribute('position').count;
    g.setAttribute('lamp', new BufferAttribute(new Float32Array(n).fill(i), 1));
    glass.push(g);
    // A halo card at the glass.
    const base = haloPositions.length / 3;
    for (const [cx, cy] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const) {
      haloPositions.push(glassAt.x, glassAt.y - 0.05, glassAt.z);
      haloCorners.push(cx, cy);
      haloLamps.push(i);
    }
    haloIndex.push(base, base + 1, base + 2, base, base + 2, base + 3);
  });
  const disposables: { dispose(): void }[] = [];

  if (lamps.length === 0) {
    return { group, setLevel: () => {}, face: () => {}, dispose: () => {} };
  }

  const fixture = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  const fixtureMaterial = new MeshStandardNodeMaterial();
  fixtureMaterial.name = 'streetlight';
  fixtureMaterial.colorNode = vec4(attribute('color', 'vec3'), 1);
  fixtureMaterial.roughnessNode = float(0.6);
  fixtureMaterial.metalnessNode = float(0.3);
  if (wetness) wetMaterial(fixtureMaterial, { wetness, ...WETNESS_TUNING.materials.metal });
  const fixtureMesh = new Mesh(fixture, fixtureMaterial);
  fixtureMesh.name = 'streetlight fixtures';
  // Thin arms: their moon shadows would be invisible, and the merged mesh spans the map, so it
  // would add a draw to every cascade everywhere.
  fixtureMesh.castShadow = false;
  fixtureMesh.receiveShadow = true;
  fixtureMesh.geometry.computeBoundingSphere();
  group.add(fixtureMesh);
  disposables.push(fixture, fixtureMaterial);

  // Each lamp's level, read by its glass and its halo.
  const levels = uniformArray(new Array<number>(lamps.length).fill(0), 'float');
  const glassColor = rgb(head.glass);
  const glassGeometry = mergeGeometries(glass);
  for (const g of glass) g.dispose();
  // Unlit: a dead lamp's glass is a dim tint, a lit one glows with its level.
  const glassMaterial = new MeshBasicNodeMaterial();
  glassMaterial.name = 'streetlight glass';
  const lampLevel = levels.element(attribute('lamp', 'float').toInt()) as unknown as Node<'float'>;
  glassMaterial.colorNode = vec4(glassColor.mul(lampLevel.mul(head.glow).add(0.04)), 1);
  const glassMesh = new Mesh(glassGeometry, glassMaterial);
  glassMesh.name = 'streetlight glass';
  glassMesh.geometry.computeBoundingSphere();
  group.add(glassMesh);
  disposables.push(glassGeometry, glassMaterial);

  // Halo cards: corners spread along the camera's right and up (uniforms set in `face`).
  const haloGeometry = new BufferGeometry();
  haloGeometry.setAttribute('position', new BufferAttribute(new Float32Array(haloPositions), 3));
  haloGeometry.setAttribute('corner', new BufferAttribute(new Float32Array(haloCorners), 2));
  haloGeometry.setAttribute('lamp', new BufferAttribute(new Float32Array(haloLamps), 1));
  haloGeometry.setIndex(haloIndex);
  haloGeometry.computeBoundingSphere();
  if (haloGeometry.boundingSphere) haloGeometry.boundingSphere.radius += halo.sizeM;
  const right = uniform(new Vector3(1, 0, 0));
  const upward = uniform(new Vector3(0, 1, 0));
  const corner = attribute('corner', 'vec2');
  const haloMaterial = new MeshBasicNodeMaterial();
  haloMaterial.name = 'streetlight halo';
  haloMaterial.transparent = true;
  keepSceneVelocity(haloMaterial);
  haloMaterial.depthWrite = false;
  haloMaterial.blending = AdditiveBlending;
  haloMaterial.positionNode = positionGeometry
    .add(right.mul(corner.x.mul(halo.sizeM / 2)))
    .add(upward.mul(corner.y.mul(halo.sizeM / 2)));
  // A soft round falloff; brighter with the lamp.
  const r2 = corner.dot(corner);
  const falloff = float(1).sub(r2).max(0).pow(4);
  const haloLevel = levels.element(attribute('lamp', 'float').toInt()) as unknown as Node<'float'>;
  const haloColor = glassColor.mul(falloff.mul(haloLevel).mul(halo.intensity));
  // Additive: the fog dims a halo (what reaches the eye) instead of mixing it to the fog's colour,
  // which would add a fog-coloured square.
  haloMaterial.fog = false;
  haloMaterial.colorNode = fog
    ? vec4(haloColor.mul(float(1).sub(fogFactorNode(fog, cameraPosition, positionWorld))), 1)
    : vec4(haloColor, 1);
  const haloMesh = new Mesh(haloGeometry, haloMaterial);
  haloMesh.name = 'streetlight halos';
  haloMesh.renderOrder = 10;
  group.add(haloMesh);
  disposables.push(haloGeometry, haloMaterial);

  const values = levels.array as number[];
  return {
    group,
    setLevel(i, level) {
      values[i] = level;
    },
    face(camera) {
      right.value.setFromMatrixColumn(camera.matrixWorld, 0);
      upward.value.setFromMatrixColumn(camera.matrixWorld, 1);
    },
    dispose() {
      for (const d of disposables) d.dispose();
      group.clear();
    },
  };
}

/** Linear RGB of the lamps' light (for the light manager). */
export function lampColor(tuning: StreetlightTuning): [number, number, number] {
  return linear(tuning.light.color);
}
