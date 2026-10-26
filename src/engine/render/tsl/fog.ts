/**
 * Height and distance fog (ARCHITECTURE §9.4, P7.2): the light lost between two points, used by
 * every lit material (`scene.fogNode`) and by the sky (the same function along its ray, so the far
 * terrain and the sky behind it fade alike). Two media add up:
 * - **haze**, exponential² in distance like `FogExp2` (clear near, closing fast far: it hides the
 *   streaming edge), filling a slab `hazeTopM` above the eye, so a ray climbing out of it (to a
 *   ridge, to the sky) crosses only `hazeTopM / Δy` of its length;
 * - a **ground layer** whose density falls off exponentially above `baseY` (a fog bank sitting in
 *   the valley), integrated exactly along the ray, its density broken up by a drifting value
 *   noise read near the eye along the ray (fog pockets that roll with the wind). The noise is ALU,
 *   not the shared noise texture: every lit material gets the fog, and the near terrain already
 *   uses all 16 fragment textures on High (ARCHITECTURE §9.3).
 * The CPU twin `fogDepth` computes the same (tests, later the AI's sight and the audio).
 */
import {
  abs,
  cameraPosition,
  dot,
  exp,
  Fn,
  float,
  floor,
  fog,
  fract,
  length,
  max,
  min,
  mix,
  positionWorld,
  select,
  sin,
  uniform,
  vec2,
} from 'three/tsl';
import type { Node, UniformNode } from 'three/webgpu';
import { Vector2, Vector3 } from 'three/webgpu';

export type FogUniforms = {
  /** Linear RGB of the fog (lit by the sky; set from the time of day). */
  readonly color: UniformNode<'vec3', Vector3>;
  /** Haze density, per m (exponential²), and more of it added on top (e.g. near the world's edge). */
  readonly haze: UniformNode<'float', number>;
  readonly hazeExtra: UniformNode<'float', number>;
  /** How far above the eye the haze reaches, m. */
  readonly hazeTopM: UniformNode<'float', number>;
  /** The ground layer's density at `baseY`, per m, and its scale height, m. */
  readonly layer: UniformNode<'float', number>;
  readonly layerHeightM: UniformNode<'float', number>;
  /** The valley floor the layer sits on, world y. */
  readonly baseY: UniformNode<'float', number>;
  /** How much the noise breaks the layer up (0 even … 1 patches from nothing to double). */
  readonly breakup: UniformNode<'float', number>;
  readonly breakupScaleM: UniformNode<'float', number>;
  /** Where along the ray the noise is read, at most this far (keeps the sky's sample smooth). */
  readonly breakupReachM: UniformNode<'float', number>;
  /** How far the noise has drifted (x, z), m. */
  readonly drift: UniformNode<'vec2', Vector2>;
};

export type FogSettings = {
  readonly haze: number;
  readonly hazeTopM: number;
  readonly layer: number;
  readonly layerHeightM: number;
  readonly baseY: number;
  readonly breakup: number;
  readonly breakupScaleM: number;
  readonly breakupReachM: number;
};

export function createFogUniforms(s: FogSettings): FogUniforms {
  return {
    color: uniform(new Vector3()),
    haze: uniform(s.haze),
    hazeExtra: uniform(0),
    hazeTopM: uniform(s.hazeTopM),
    layer: uniform(s.layer),
    layerHeightM: uniform(s.layerHeightM),
    baseY: uniform(s.baseY),
    breakup: uniform(s.breakup),
    breakupScaleM: uniform(s.breakupScaleM),
    breakupReachM: uniform(s.breakupReachM),
    drift: uniform(new Vector2()),
  };
}

/** Below this |Δy / H| the layer integral uses its series (no 0/0). */
const FLAT = 1e-3;
/** Exponents are clamped here: a point far below the floor isn't infinitely dense. */
const MAX_EXPONENT = 20;
/** The value noise's hash (the classic sine hash: fine at the few hundred cells it sees). */
const HASH = [127.1, 311.7] as const;
const HASH_SCALE = 43758.5453;

const hashNode = (cell: Node<'vec2'>): Node<'float'> =>
  fract(sin(dot(cell, vec2(HASH[0], HASH[1]))).mul(HASH_SCALE));

/** TSL: smooth value noise in [0, 1], one cell a unit. */
const valueNoiseNode = Fn(([p]: [Node<'vec2'>]) => {
  const i = floor(p).toVar();
  const f = fract(p);
  const w = f.mul(f).mul(f.mul(-2).add(3));
  const a = hashNode(i);
  const b = hashNode(i.add(vec2(1, 0)));
  const c = hashNode(i.add(vec2(0, 1)));
  const d = hashNode(i.add(vec2(1, 1)));
  return mix(mix(a, b, w.x), mix(c, d, w.x), w.y);
});

const hashCpu = (x: number, y: number): number => {
  const v = Math.sin(x * HASH[0] + y * HASH[1]) * HASH_SCALE;
  return v - Math.floor(v);
};

/** CPU twin of the breakup noise at world (x, z) (already shifted by the drift), 0–1. */
export function fogBreakupNoise(x: number, z: number, scaleM: number): number {
  const px = x / scaleM;
  const pz = z / scaleM;
  const ix = Math.floor(px);
  const iz = Math.floor(pz);
  const fx = px - ix;
  const fz = pz - iz;
  const wx = fx * fx * (3 - 2 * fx);
  const wz = fz * fz * (3 - 2 * fz);
  const top = hashCpu(ix, iz) + (hashCpu(ix + 1, iz) - hashCpu(ix, iz)) * wx;
  const bottom = hashCpu(ix, iz + 1) + (hashCpu(ix + 1, iz + 1) - hashCpu(ix, iz + 1)) * wx;
  return top + (bottom - top) * wz;
}

/** TSL: optical depth between `from` and `to` (world). */
export function fogDepthNode(u: FogUniforms, from: Node<'vec3'>, to: Node<'vec3'>): Node<'float'> {
  const ray = to.sub(from).toVar();
  const l = length(ray).toVar();
  const dy = ray.y;
  // Haze: the share of the ray inside the slab above the eye.
  const inSlab = min(1, u.hazeTopM.div(max(dy, 1e-3)));
  const h = u.haze.add(u.hazeExtra).mul(l).mul(inSlab);
  const haze = h.mul(h);
  // Layer: ∫ a·e^(−(y − y0)/H) ds along the ray = a·L·(e_from − e_to)/(Δy/H).
  const eFrom = exp(min(from.y.sub(u.baseY).negate().div(u.layerHeightM), MAX_EXPONENT));
  const eTo = exp(min(to.y.sub(u.baseY).negate().div(u.layerHeightM), MAX_EXPONENT));
  const x = dy.div(u.layerHeightM);
  const mean = select(
    abs(x).lessThan(FLAT),
    eFrom.mul(float(1).sub(x.mul(0.5))),
    eFrom.sub(eTo).div(x),
  );
  // Breakup, read near the eye along the ray.
  const reach = min(l, u.breakupReachM).div(max(l, 1e-3));
  const p = from.xz.add(ray.xz.mul(reach)).sub(u.drift);
  const n = valueNoiseNode(p.div(u.breakupScaleM));
  const patch = float(1)
    .add(u.breakup.mul(n.mul(2).sub(1)))
    .max(0);
  return haze.add(u.layer.mul(l).mul(mean).mul(patch));
}

/** TSL: the share of the light lost to fog between `from` and `to`, 0–1. */
export function fogFactorNode(u: FogUniforms, from: Node<'vec3'>, to: Node<'vec3'>): Node<'float'> {
  return float(1).sub(exp(fogDepthNode(u, from, to).negate()));
}

/** The scene's fog (`scene.fogNode`): every fogged material, from the eye to its pixel. */
export function sceneFogNode(u: FogUniforms): Node<'vec4'> {
  return fog(u.color, fogFactorNode(u, cameraPosition, positionWorld));
}

/** How far the sky is taken to be along its ray (well past the valley: the haze slab caps it). */
export const SKY_FOG_DISTANCE_M = 5000;

/** TSL: the fog's share for the sky in direction `dir` (unit, world). */
export function skyFogFactorNode(u: FogUniforms, dir: Node<'vec3'>): Node<'float'> {
  return fogFactorNode(u, cameraPosition, cameraPosition.add(dir.mul(SKY_FOG_DISTANCE_M)));
}

/**
 * CPU twin of {@link fogDepthNode}. `noise(x, z)` stands in for the breakup texture (0–1; 0.5 is
 * neutral).
 */
export function fogDepth(
  s: FogSettings,
  from: Vector3,
  to: Vector3,
  noise: (x: number, z: number) => number = () => 0.5,
  drift: Vector2 = new Vector2(),
): number {
  const rx = to.x - from.x;
  const ry = to.y - from.y;
  const rz = to.z - from.z;
  const l = Math.hypot(rx, ry, rz);
  const inSlab = Math.min(1, s.hazeTopM / Math.max(ry, 1e-3));
  const h = s.haze * l * inSlab;
  const eFrom = Math.exp(Math.min(-(from.y - s.baseY) / s.layerHeightM, MAX_EXPONENT));
  const eTo = Math.exp(Math.min(-(to.y - s.baseY) / s.layerHeightM, MAX_EXPONENT));
  const x = ry / s.layerHeightM;
  const mean = Math.abs(x) < FLAT ? eFrom * (1 - x / 2) : (eFrom - eTo) / x;
  const reach = Math.min(l, s.breakupReachM) / Math.max(l, 1e-3);
  const n = noise(from.x + rx * reach - drift.x, from.z + rz * reach - drift.y);
  const patch = Math.max(0, 1 + s.breakup * (n * 2 - 1));
  return h * h + s.layer * l * mean * patch;
}
