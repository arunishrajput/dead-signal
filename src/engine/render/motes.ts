/**
 * Motes (ARCHITECTURE §9.4, P7.7): small soft sprites floating round the camera. Stateless like
 * the rain's drops: each is a hash of its instance index, wrapped into a box that follows the
 * camera (so it stays put in the world as the camera moves), wandering round its spot on slow
 * sines. One kind of sprite, two uses:
 * - **glowing** (fireflies): their own light, a pulse every few seconds; outside shelters.
 * - **lit** (dust): only the light they catch, the ambient and the packed spot lights (they shine
 *   in the torch's beam; P10.5b: near the lights' axes, wide lamps faintly, never brighter than
 *   `maxLight`); inside shelters only.
 * A sprite smaller than `minPixels` is drawn at that size and dimmed by the area it lost, so far
 * ones fade instead of flickering. Additive; distant ones fade in the fog.
 */
import {
  attribute,
  cameraPosition,
  cos,
  cross,
  exp,
  Fn,
  float,
  fract,
  hash,
  instanceIndex,
  length,
  max,
  min,
  mix,
  normalize,
  select,
  sin,
  smoothstep,
  uniform,
  varying,
  vec3,
  vec4,
} from 'three/tsl';
import type { Camera, Node, UniformNode } from 'three/webgpu';
import {
  AdditiveBlending,
  BufferAttribute,
  Color,
  DoubleSide,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';
import type { VolumetricLightNodes } from './post/volumetric';
import type { Shelters } from './shelters';
import { createShelterNodes } from './shelters';
import type { FogUniforms } from './tsl/fog';
import { fogFactorNode } from './tsl/fog';
import type { PackedLightBeam } from './tsl/packed-lights';
import { packedLightAt } from './tsl/packed-lights';
import { keepSceneVelocity } from './tsl/velocity';

export type MoteSettings = {
  /** The box of motes round the camera, m (x, y, z). */
  readonly boxM: readonly [number, number, number];
  /** The box's centre above the eye, m (negative: fireflies keep near the ground). */
  readonly offsetYM: number;
  /** A sprite's radius, m, and the least it is drawn, pixels. */
  readonly sizeM: number;
  readonly minPixels: number;
  /** How far each wanders round its spot, m, over a period in this range, s. */
  readonly wanderM: number;
  readonly wanderPeriodS: readonly [number, number];
  /** Where they float: only `outside` shelters (fireflies) or only `inside` them (dust). */
  readonly region: 'outside' | 'inside';
  /**
   * Their own light (sRGB colour × `gain`), one pulse a period (a range, s) lit for `onShare` of
   * it; null: they only catch light.
   */
  readonly glow: {
    readonly color: string;
    readonly gain: number;
    readonly periodS: readonly [number, number];
    readonly onShare: number;
  } | null;
  /** Light caught: the ambient × `ambientGain` and the packed lights × `lightGain`. */
  readonly ambientGain: number;
  readonly lightGain: number;
  /**
   * P10.5b: the packed lights count only near their axes, wide lamps faintly (`PackedLightBeam`):
   * dust in the torch's beam, not round every bulb. None: every light's whole cone.
   */
  readonly beam?: PackedLightBeam;
  /**
   * P10.5b: the brightest a sprite is drawn (linear, its brightest channel, after the dimming):
   * below the bloom's knee, so a speck by a bulb stays a speck. None: unclamped (fireflies).
   */
  readonly maxLight?: number;
  /** P10.5b: the share of the tier's count drawn (default 1). */
  readonly density?: number;
  /** Nearer the eye than this they fade out (no blobs on the lens), m. */
  readonly nearFadeM: number;
  readonly maxShelters: number;
  readonly shelterRangeM: number;
};

export type MoteInputs = {
  /** The share of motes out, 0–1 (the game's: night and weather for fireflies). */
  readonly amount: UniformNode<'float', number>;
  readonly shelters: Shelters;
  /** Spot lights they catch (the volumetric light's packed lights). */
  readonly lights?: VolumetricLightNodes;
  readonly fog?: FogUniforms;
};

export type MoteUpdate = {
  readonly camera: Camera;
  readonly dtS: number;
  /** The view's height in pixels (the least sprite size is in pixels). */
  readonly viewportHeightPx: number;
};

export type Motes = {
  readonly mesh: Mesh;
  /** Linear RGB they catch from the sky (set by the game each frame). */
  readonly ambient: UniformNode<'vec3', Vector3>;
  /** The tier's count (× the settings' `density`); drawn from the next `update`. */
  setCount(count: number): void;
  readonly count: number;
  update(u: MoteUpdate): void;
  dispose(): void;
};

const TAU = Math.PI * 2;
const _cam = new Vector3();

/** Motes drawn for a tier's `count`: × `density` (default 1), whole, within the capacity. */
export function moteCount(count: number, density: number | undefined, capacity: number): number {
  return Math.max(0, Math.min(capacity, Math.floor(count * (density ?? 1))));
}

/** Linear in [0, 1) per (index, salt): three's `hash` of a spread seed. */
const rand = (salt: number): Node<'float'> => hash(instanceIndex.add(salt * 7919));

export function createMotes(settings: MoteSettings, inputs: MoteInputs, capacity: number): Motes {
  const box = uniform(new Vector3(...settings.boxM));
  const eye = uniform(new Vector3());
  const time = uniform(0);
  const pixelAngle = uniform(0.001);
  const ambient = uniform(new Vector3(0.02, 0.025, 0.035));
  const shelterNodes = createShelterNodes(inputs.shelters, {
    max: settings.maxShelters,
    rangeM: settings.shelterRangeM,
  });
  const glow = settings.glow;
  const glowColor = new Color(glow?.color ?? '#000000');

  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.instanceCount = capacity;
  const material = new MeshBasicNodeMaterial();
  material.name = 'motes';
  material.transparent = true;
  keepSceneVelocity(material);
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  material.fog = false;
  // The sprite's axes come from cross products: its winding depends on the view.
  material.side = DoubleSide;
  // Additive, no depth write: three's back-then-front passes for a transparent double-sided
  // material would only double the draw (P18.1).
  material.forceSinglePass = true;
  const corner = attribute('position', 'vec3');
  const light = varying(vec3(0), 'vMoteLight');
  material.positionNode = Fn(() => {
    const centre = eye.add(vec3(0, settings.offsetYM, 0));
    const seed = vec3(rand(0), rand(1), rand(2)).mul(box);
    const home = centre.add(fract(seed.sub(centre).div(box)).sub(0.5).mul(box));
    const [w0, w1] = settings.wanderPeriodS;
    const w = float(TAU).div(mix(w0, w1, rand(3)));
    const phase = rand(4).mul(TAU);
    const wander = vec3(
      sin(time.mul(w).add(phase)),
      sin(time.mul(w.mul(0.73)).add(phase.mul(1.7))).mul(0.5),
      cos(time.mul(w.mul(0.89)).add(phase.mul(2.3))),
    ).mul(settings.wanderM);
    const p = home.add(wander).toVar();
    const inside = shelterNodes.sheltered(p).greaterThan(0.5);
    const where = settings.region === 'inside' ? inside : inside.not();
    const alive = rand(5).lessThan(inputs.amount).and(where);
    const view = p.sub(cameraPosition);
    const distance = max(length(view), 1e-3);
    const side0 = cross(view, vec3(0, 1, 0));
    const side = select(length(side0).greaterThan(1e-4), normalize(side0), vec3(1, 0, 0));
    const up = normalize(cross(side, view));
    const size = max(settings.sizeM, distance.mul(pixelAngle).mul(settings.minPixels));
    // Drawn bigger than it is: as dim as the area it gained; near the lens and in the fog: gone.
    const lost = float(settings.sizeM).div(size);
    const fogFade = inputs.fog
      ? float(1).sub(fogFactorNode(inputs.fog, cameraPosition, p))
      : float(1);
    const fade = lost
      .mul(lost)
      .mul(smoothstep(settings.nearFadeM * 0.5, settings.nearFadeM, distance))
      .mul(fogFade);
    let caught: Node<'vec3'> = vec3(ambient.mul(settings.ambientGain));
    if (inputs.lights) {
      caught = caught.add(packedLightAt(inputs.lights, p, settings.lightGain, settings.beam));
    }
    if (glow) {
      const [b0, b1] = glow.periodS;
      const t = fract(time.div(mix(b0, b1, rand(6))).add(rand(7)));
      const pulse = smoothstep(0, 0.06, t).mul(
        float(1).sub(smoothstep(glow.onShare * 0.4, glow.onShare, t)),
      );
      const own = vec3(glowColor.r, glowColor.g, glowColor.b).mul(pulse.mul(glow.gain));
      caught = caught.add(own);
    }
    let lit: Node<'vec3'> = caught.mul(fade);
    if (settings.maxLight !== undefined) {
      // Scaled down to the cap by its brightest channel, so the hue stays.
      const peak = max(lit.x, max(lit.y, lit.z));
      lit = lit.mul(min(float(settings.maxLight).div(max(peak, 1e-6)), 1));
    }
    light.assign(select(alive, lit, vec3(0)));
    const offset = side.mul(corner.x.mul(size)).add(up.mul(corner.y.mul(size)));
    return select(alive, p.add(offset), p);
  })();
  material.colorNode = Fn(() => {
    const r2 = corner.x.mul(corner.x).add(corner.y.mul(corner.y));
    // A soft dot, gone at the quad's edge.
    const dot = exp(r2.mul(-4)).mul(float(1).sub(smoothstep(0.7, 1, r2)));
    return vec4(light.mul(dot), 1);
  })();
  const mesh = new Mesh(geometry, material);
  mesh.name = settings.glow ? 'motes (glowing)' : 'motes';
  mesh.frustumCulled = false;
  mesh.renderOrder = 13;

  let count = moteCount(capacity, settings.density, capacity);
  let timeS = 0;
  return {
    mesh,
    ambient,
    setCount(n) {
      count = moteCount(n, settings.density, capacity);
    },
    get count() {
      return count;
    },
    update(u) {
      u.camera.updateMatrixWorld();
      _cam.setFromMatrixPosition(u.camera.matrixWorld);
      eye.value.copy(_cam);
      timeS += u.dtS;
      time.value = timeS;
      const camera = u.camera as Camera & { fov?: number };
      const fovRad = ((camera.fov ?? 75) * Math.PI) / 180;
      pixelAngle.value = (2 * Math.tan(fovRad / 2)) / Math.max(1, u.viewportHeightPx);
      shelterNodes.pack(_cam.x, _cam.z);
      // None out, or indoor motes with no shelter near: no draw at all.
      const none =
        inputs.amount.value <= 0 ||
        (settings.region === 'inside' && shelterNodes.count.value === 0);
      geometry.instanceCount = none ? 0 : count;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
