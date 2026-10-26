import { bayer4 } from '@engine/render/tsl/dither';
import {
  attribute,
  cameraViewMatrix,
  float,
  mix,
  normalGeometry,
  positionGeometry,
  screenCoordinate,
  select,
  smoothstep,
  uniform,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Camera, Node, UniformNode } from 'three/webgpu';
import { DoubleSide, MeshBasicNodeMaterial, Vector3 } from 'three/webgpu';

/**
 * Shader instancing for scattered things (P5.3/P5.4, ADR-0014): plain meshes at the origin over
 * an `InstancedBufferGeometry` with, per instance, `instanceA` = (x, y, z, scale) and
 * `instanceB` = (yaw, phase, then two values the kind decides: a tree's model, a prop's ground
 * normal x and z). The material places each vertex (`placeVertex`) and turns its normal
 * (`placeNormal`); every LOD fades by the viewer's distance to the instance's root with
 * complementary Bayer dithers (`lodMask`).
 */

/**
 * The player's eye, for the LOD bands. Not `cameraPosition`: in a shadow pass that is the shadow
 * camera's (tens of metres away up the light), so LOD0 would mask itself out and cast nothing
 * (P6.3: trees cast no shadows until then). The renderers set it from the player's camera each
 * frame (`setViewer`).
 */
const viewer = uniform(new Vector3());

/** Call once a frame, before drawing, with the player's camera. */
export function setViewer(camera: Camera): void {
  viewer.value.setFromMatrixPosition(camera.matrixWorld);
}

/** LOD distances shared by a kind's materials; quality tiers change them. */
export type LodUniforms = {
  readonly lod0M: UniformNode<'float', number>;
  /** Where LOD1 gives way to impostors, or (no impostors) fades out. */
  readonly lod1M: UniformNode<'float', number>;
  readonly fadeM: UniformNode<'float', number>;
};

export function createLodUniforms(lod0M: number, lod1M: number, fadeM: number): LodUniforms {
  return { lod0M: uniform(lod0M), lod1M: uniform(lod1M), fadeM: uniform(fadeM) };
}

export type LodBand = 'lod0' | 'lod1' | 'impostor';

/** True where this pixel of an instance at `distance` belongs to the LOD `band`. */
export function lodMask(band: LodBand, lods: LodUniforms, distance: Node<'float'>): Node<'bool'> {
  const threshold = bayer4(vec2(screenCoordinate.xy));
  const near = (opacity: Node<'float'>) => opacity.greaterThan(threshold);
  const far = (opacity: Node<'float'>) => opacity.greaterThan(float(15 / 16).sub(threshold));
  const in0 = smoothstep(lods.lod0M.sub(lods.fadeM), lods.lod0M.add(lods.fadeM), distance);
  const in1 = smoothstep(lods.lod1M.sub(lods.fadeM), lods.lod1M.add(lods.fadeM), distance);
  if (band === 'lod0') return near(float(1).sub(in0));
  if (band === 'impostor') return far(in1);
  // LOD1 comes in after LOD0 (as the farther one) and gives way to impostors or nothing (as the
  // nearer).
  const mid = lods.lod0M.add(lods.lod1M).mul(0.5);
  return select(distance.lessThan(mid), far(in0), near(float(1).sub(in1)));
}

/** The per-instance values. */
export function perInstance() {
  const a = attribute('instanceA', 'vec4');
  const b = attribute('instanceB', 'vec4');
  return {
    root: a.xyz,
    scale: a.w,
    yaw: b.x,
    phase: b.y,
    /** The kind's own two values. */
    extra: b.zw,
    distance: viewer.xz.distance(a.xz),
  };
}

/** Turns a vector about +y by `yaw` (three's `makeRotationY`). */
export function turnY(v: Node<'vec3'>, yaw: Node<'float'>): Node<'vec3'> {
  const c = yaw.cos();
  const s = yaw.sin();
  return vec3(v.x.mul(c).add(v.z.mul(s)), v.y, v.z.mul(c).sub(v.x.mul(s)));
}

/**
 * Tilts a vector by the rotation taking +y to `up` (unit): Rodrigues with a = y × up and
 * c = up.y, `v c + a × v + a (a · v) / (1 + c)` (never needs to flip over, so 1 + c > 0).
 */
export function tiltTo(v: Node<'vec3'>, up: Node<'vec3'>): Node<'vec3'> {
  const a = vec3(up.z, float(0), up.x.negate());
  const c = up.y;
  return v
    .mul(c)
    .add(a.cross(v))
    .add(a.mul(a.dot(v)).div(c.add(1)));
}

/** The up the instance stands on: +y blended by `align` towards the ground normal (extra.xy). */
export function groundUp(align: number): Node<'vec3'> {
  const { extra } = perInstance();
  const ny = float(1).sub(extra.x.mul(extra.x)).sub(extra.y.mul(extra.y)).max(0).sqrt();
  const ground = vec3(extra.x, ny, extra.y);
  return mix(vec3(0, 1, 0), ground, align).normalize();
}

/**
 * The vertex's world position: scaled, turned by the yaw, tilted to `up` (or upright), lowered
 * by `sinkM` (× scale) and placed on the root. Add sway on top.
 */
export function placeVertex(up: Node<'vec3'> | null = null, sinkM = 0): Node<'vec3'> {
  const t = perInstance();
  const local = turnY(positionGeometry.mul(t.scale), t.yaw);
  const tilted = up ? tiltTo(local, up) : local;
  return tilted.add(t.root).sub(vec3(0, t.scale.mul(sinkM), 0));
}

/** The vertex normal turned (and tilted) the same way, in world and view space. */
export function placeNormal(up: Node<'vec3'> | null = null) {
  const turned = turnY(normalGeometry, perInstance().yaw);
  const world = (up ? tiltTo(turned, up) : turned).normalize();
  return { world, view: cameraViewMatrix.mul(vec4(world, 0)).xyz.normalize() };
}

/**
 * A depth-only prepass material (alpha-tested by its `maskNode`), pushed a hair away from the
 * camera so the lit pass's own depth, computed by a different shader, never lands just behind it.
 */
export function depthPrepass(name: string): MeshBasicNodeMaterial {
  const m = new MeshBasicNodeMaterial();
  m.name = name;
  m.side = DoubleSide;
  m.colorWrite = false;
  m.polygonOffset = true;
  m.polygonOffsetFactor = 1;
  m.polygonOffsetUnits = 1;
  return m;
}
