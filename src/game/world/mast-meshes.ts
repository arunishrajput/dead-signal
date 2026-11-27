import type { MAST_TUNING } from '@content/tuning/mast';
import type { FogUniforms } from '@engine/render/tsl/fog';
import { fogFactorNode } from '@engine/render/tsl/fog';
import { keepSceneVelocity } from '@engine/render/tsl/velocity';
import { rgb } from '@engine/render/tsl/weathering';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  attribute,
  cameraPosition,
  float,
  max,
  min,
  positionGeometry,
  positionWorld,
  uniform,
  vec4,
} from 'three/tsl';
import type { Camera } from 'three/webgpu';
import {
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { ladderPoint, rungHeights } from './mast-ladder';

export type MastTuning = typeof MAST_TUNING;

export type MastMeshes = {
  readonly group: Group;
  readonly lattice: Mesh;
  /** The lights' level now (0 dark … 1). */
  setLevel(level: number): void;
  /** Turns the halo cards to face this camera; call once a frame. */
  face(camera: Camera): void;
  dispose(): void;
};

const _m = new Matrix4();
const _q = new Quaternion();
const _s = new Vector3(1, 1, 1);
const _y = new Vector3(0, 1, 0);

/** A square member of side `w` from `a` to `b`. */
function member(a: Vector3, b: Vector3, w: number): BufferGeometry {
  const length = a.distanceTo(b);
  const g = new BoxGeometry(w, length, w);
  _q.setFromUnitVectors(_y, new Vector3().subVectors(b, a).normalize());
  g.applyMatrix4(_m.compose(new Vector3().addVectors(a, b).multiplyScalar(0.5), _q, _s));
  g.deleteAttribute('uv');
  return g;
}

/** The lattice's corner at height `h` (0 … heightM), corner `i` (0–3), about the foot. */
function corner(t: MastTuning, h: number, i: number, foot: Vector3): Vector3 {
  const half = (t.baseM + (t.topM - t.baseM) * (h / t.heightM)) / 2;
  const sx = i === 0 || i === 3 ? -1 : 1;
  const sz = i < 2 ? -1 : 1;
  return new Vector3(foot.x + sx * half, foot.y + h, foot.z + sz * half);
}

/**
 * The mast (P16.3): a tapering square lattice (four legs, X-braced faces per section) merged into
 * one mesh, and its aviation lights as camera-facing additive halo cards with a hot core, one draw:
 * a blink level for all, fogged only by `1 − pierce` of the fog so they read across the valley.
 */
export function createMastMeshes(t: MastTuning, foot: Vector3, fog?: FogUniforms): MastMeshes {
  const group = new Group();
  group.name = 'mast';
  const parts: BufferGeometry[] = [];
  const sections = Math.round(t.heightM / t.sectionM);
  for (let s = 0; s < sections; s++) {
    const h0 = s * t.sectionM;
    const h1 = Math.min(t.heightM, h0 + t.sectionM);
    for (let i = 0; i < 4; i++) {
      const a0 = corner(t, h0, i, foot);
      const a1 = corner(t, h1, i, foot);
      const b0 = corner(t, h0, (i + 1) % 4, foot);
      const b1 = corner(t, h1, (i + 1) % 4, foot);
      parts.push(member(a0, a1, t.legM));
      parts.push(member(a0, b1, t.braceM));
      parts.push(member(b0, a1, t.braceM));
      parts.push(member(a1, b1, t.braceM));
    }
  }
  // The ladder up the south face (P17.4): two rails and the rungs, merged into the lattice.
  const L = t.ladder;
  const at = (h: number, dx: number): Vector3 => {
    const p = ladderPoint(t, foot, h, { x: 0, y: 0, z: 0 });
    return new Vector3(p.x + dx, p.y, p.z);
  };
  for (const side of [-1, 1]) {
    const dx = (side * L.widthM) / 2;
    parts.push(member(at(0, dx), at(L.topM + 1, dx), L.railM));
  }
  for (const h of rungHeights(t)) {
    parts.push(member(at(h, -L.widthM / 2), at(h, L.widthM / 2), L.railM * 0.7));
  }
  const geometry = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  geometry.computeBoundingSphere();
  const latticeMaterial = new MeshStandardNodeMaterial();
  latticeMaterial.name = 'mast';
  latticeMaterial.colorNode = vec4(rgb(t.color), 1);
  latticeMaterial.roughnessNode = float(0.7);
  latticeMaterial.metalnessNode = float(0.4);
  const lattice = new Mesh(geometry, latticeMaterial);
  lattice.name = 'mast lattice';
  // Thin members over a huge span: no shadows (a draw in every cascade, invisible lines).
  lattice.castShadow = false;
  lattice.receiveShadow = false;
  group.add(lattice);

  // The lights: one card per corner at each height, its corners spread along the camera's axes.
  const positions: number[] = [];
  const corners: number[] = [];
  const index: number[] = [];
  let n = 0;
  for (const h of t.lights.heightsM) {
    for (let i = 0; i < 4; i++) {
      const c = corner(t, h, i, foot);
      for (const [cx, cy] of [
        [-1, -1],
        [1, -1],
        [1, 1],
        [-1, 1],
      ] as const) {
        positions.push(c.x, c.y, c.z);
        corners.push(cx, cy);
      }
      index.push(n, n + 1, n + 2, n, n + 2, n + 3);
      n += 4;
    }
  }
  const haloGeometry = new BufferGeometry();
  haloGeometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  haloGeometry.setAttribute('corner', new BufferAttribute(new Float32Array(corners), 2));
  haloGeometry.setIndex(index);
  haloGeometry.computeBoundingSphere();
  // Drawn along the camera's ray (possibly nearer): never culled by its own bounds.
  if (haloGeometry.boundingSphere) haloGeometry.boundingSphere.radius += t.lights.haloM;
  const right = uniform(new Vector3(1, 0, 0));
  const upward = uniform(new Vector3(0, 1, 0));
  const level = uniform(0);
  const corner2 = attribute('corner', 'vec2');
  const haloMaterial = new MeshBasicNodeMaterial();
  haloMaterial.name = 'mast lights';
  haloMaterial.transparent = true;
  keepSceneVelocity(haloMaterial);
  haloMaterial.depthWrite = false;
  haloMaterial.blending = AdditiveBlending;
  haloMaterial.fog = false;
  // Past the far plane, drawn nearer along the ray at the same angular size (and never smaller
  // than `minAngleRad`), so the eye on the ridge is seen from anywhere in the valley.
  const toLight = positionGeometry.sub(cameraPosition);
  const distance = toLight.length();
  const pull = min(float(1), float(t.lights.drawWithinM).div(distance));
  const size = max(float(t.lights.haloM), distance.mul(t.lights.minAngleRad)).mul(pull).mul(0.5);
  haloMaterial.positionNode = cameraPosition
    .add(toLight.mul(pull))
    .add(right.mul(corner2.x.mul(size)))
    .add(upward.mul(corner2.y.mul(size)));
  // A hot core in a soft glow.
  const r2 = corner2.dot(corner2);
  const glow = float(1).sub(r2).max(0).pow(6);
  const core = float(1)
    .sub(r2.div(t.lights.coreShare * t.lights.coreShare))
    .max(0);
  const strength = glow.add(core.mul(3)).mul(level).mul(t.lights.intensity);
  const veil = fog
    ? float(1).sub(fogFactorNode(fog, cameraPosition, positionWorld).mul(1 - t.lights.pierce))
    : float(1);
  haloMaterial.colorNode = vec4(rgb(t.lights.color).mul(strength).mul(veil), 1);
  const halos = new Mesh(haloGeometry, haloMaterial);
  halos.name = 'mast lights';
  halos.frustumCulled = false;
  halos.renderOrder = 10;
  group.add(halos);

  return {
    group,
    lattice,
    setLevel(v) {
      level.value = v;
    },
    face(camera) {
      right.value.setFromMatrixColumn(camera.matrixWorld, 0);
      upward.value.setFromMatrixColumn(camera.matrixWorld, 1);
    },
    dispose() {
      geometry.dispose();
      latticeMaterial.dispose();
      haloGeometry.dispose();
      haloMaterial.dispose();
      group.clear();
    },
  };
}

/**
 * The lights' blink at `elapsedS` (pure): on for `onShare` of each period with soft edges, scaled
 * by night (1) or day (`dayLevel`).
 */
export function mastBlink(t: MastTuning['lights'], elapsedS: number, night: boolean): number {
  const phase = ((elapsedS % t.periodS) + t.periodS) % t.periodS;
  const on = t.periodS * t.onShare;
  const up = Math.min(1, phase / t.edgeS);
  const down = Math.min(1, Math.max(0, (on - phase) / t.edgeS));
  const blink = phase < on ? Math.min(up, down) : 0;
  return blink * (night ? 1 : t.dayLevel);
}
