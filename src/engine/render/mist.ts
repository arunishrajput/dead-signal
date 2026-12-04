/**
 * Low mist over water (ARCHITECTURE §9.4, P7.7): soft horizontal sheets ("cards") laid along a
 * river's centreline in layers above its bed (`planMistCards`, pure), drifting on the wind through
 * the shared noise texture. Fog-coloured (the game sets `ambient`), so the volumetric light passes
 * through them as through the fog. They fade near the eye, edge-on (the eye at a sheet's height)
 * and toward the edge of their range; sheets beyond it collapse in the vertex shader.
 */
import {
  abs,
  attribute,
  cameraPosition,
  cos,
  Fn,
  float,
  length,
  positionWorld,
  select,
  sin,
  smoothstep,
  uniform,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import type { Camera, UniformNode } from 'three/webgpu';
import {
  BufferAttribute,
  DoubleSide,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  Vector2,
  Vector3,
} from 'three/webgpu';
import { noiseTex } from './tsl/noise-texture';
import { keepSceneVelocity } from './tsl/velocity';

export type MistSettings = {
  /** A sheet's size across and along the river, m (each scaled by 0.8–1.2). */
  readonly sizeM: readonly [across: number, along: number];
  /** A sheet every `spacingM` along the river per layer, up to `jitterM` off the centreline. */
  readonly spacingM: number;
  readonly jitterM: number;
  /** The layers' heights above the bed, m (layer 0 first: lower tiers draw fewer). */
  readonly heightsM: readonly number[];
  /** Opacity where it's thickest at full amount. */
  readonly opacity: number;
  /** The noise's feature size, m, and how fast the wind drifts it, × the wind's strength. */
  readonly noiseScaleM: number;
  readonly driftMps: number;
  /** Sheets within `rangeM` of the camera show, fading over its last quarter. */
  readonly rangeM: number;
  /** Closer to the eye than this, and with the eye within `edgeOnM` of a sheet's height: gone. */
  readonly nearFadeM: number;
  readonly edgeOnM: number;
  /** Brightness: the ambient (the fog's colour) × this. */
  readonly ambientGain: number;
};

/** A river's centreline: dense points with the bed's height at each. */
export type MistLine = {
  readonly x: ArrayLike<number>;
  readonly z: ArrayLike<number>;
  readonly y: ArrayLike<number>;
  readonly count: number;
};

export type MistPlan = {
  /** Per sheet: centre (x, y, z), yaw (rad, its along axis from +Z toward +X). */
  readonly cards: Float32Array;
  /** Per sheet: size across and along, a random seed, its layer. */
  readonly shapes: Float32Array;
  /** Sheets per layer (all of layer 0, then layer 1, …). */
  readonly perLayer: number;
  readonly count: number;
};

/** Sheets along `line` every `spacingM`, one per layer at each spot, layer by layer. */
export function planMistCards(
  line: MistLine,
  settings: Pick<MistSettings, 'sizeM' | 'spacingM' | 'jitterM' | 'heightsM'>,
  random: () => number,
): MistPlan {
  // Arc length per point, then spots every `spacingM` along it.
  const s = new Float64Array(line.count);
  for (let i = 1; i < line.count; i++) {
    const dx = (line.x[i] as number) - (line.x[i - 1] as number);
    const dz = (line.z[i] as number) - (line.z[i - 1] as number);
    s[i] = (s[i - 1] as number) + Math.hypot(dx, dz);
  }
  const length = line.count > 1 ? (s[line.count - 1] as number) : 0;
  const perLayer = line.count > 1 ? Math.max(1, Math.floor(length / settings.spacingM)) : 0;
  const layers = settings.heightsM.length;
  const count = perLayer * layers;
  const cards = new Float32Array(count * 4);
  const shapes = new Float32Array(count * 4);
  for (let layer = 0; layer < layers; layer++) {
    let seg = 1;
    for (let k = 0; k < perLayer; k++) {
      // Each layer offset by half a spacing, so the layers' gaps don't line up.
      const at = Math.min(length, (k + 0.5 + (layer % 2) * 0.5) * settings.spacingM);
      while (seg < line.count - 1 && (s[seg] as number) < at) seg++;
      const a = seg - 1;
      const span = (s[seg] as number) - (s[a] as number);
      const t = span > 0 ? (at - (s[a] as number)) / span : 0;
      const ax = line.x[a] as number;
      const az = line.z[a] as number;
      const dx = (line.x[seg] as number) - ax;
      const dz = (line.z[seg] as number) - az;
      const yaw = Math.atan2(dx, dz);
      const across = (random() * 2 - 1) * settings.jitterM;
      const bed = (line.y[a] as number) + ((line.y[seg] as number) - (line.y[a] as number)) * t;
      const o = (layer * perLayer + k) * 4;
      cards[o] = ax + dx * t + Math.cos(yaw) * across;
      cards[o + 1] = bed + (settings.heightsM[layer] as number) + (random() - 0.5) * 0.3;
      cards[o + 2] = az + dz * t - Math.sin(yaw) * across;
      cards[o + 3] = yaw + (random() - 0.5) * 0.3;
      shapes[o] = settings.sizeM[0] * (0.8 + random() * 0.4);
      shapes[o + 1] = settings.sizeM[1] * (0.8 + random() * 0.4);
      shapes[o + 2] = random();
      shapes[o + 3] = layer;
    }
  }
  return { cards, shapes, perLayer, count };
}

/** Whether any card stands within `rangeM` of (x, z): past that range a card draws nothing. */
export function mistInRange(plan: MistPlan, x: number, z: number, rangeM: number): boolean {
  const r2 = rangeM * rangeM;
  for (let k = 0; k < plan.count; k++) {
    const dx = (plan.cards[k * 4] as number) - x;
    const dz = (plan.cards[k * 4 + 2] as number) - z;
    if (dx * dx + dz * dz < r2) return true;
  }
  return false;
}

export type MistInputs = {
  /** How thick, 0 none … 1 (the game's: the fog layer and the night). */
  readonly amount: UniformNode<'float', number>;
};

export type MistUpdate = {
  readonly camera: Camera;
  readonly dtS: number;
  /** The wind's drift (x, z), m/s at strength 1 × its strength. */
  readonly windX: number;
  readonly windZ: number;
};

export type Mist = {
  readonly mesh: Mesh;
  /** Linear RGB of the fog (set by the game each frame). */
  readonly ambient: UniformNode<'vec3', Vector3>;
  /** Layers drawn (the tier's); 0 draws nothing. */
  setLayers(layers: number): void;
  update(u: MistUpdate): void;
  dispose(): void;
};

export function createMist(settings: MistSettings, plan: MistPlan, inputs: MistInputs): Mist {
  const eye = uniform(new Vector3());
  const drift = uniform(new Vector2());
  const ambient = uniform(new Vector3(0.02, 0.025, 0.035));
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3),
  );
  geometry.setIndex([0, 2, 1, 0, 3, 2]);
  geometry.setAttribute('card', new InstancedBufferAttribute(plan.cards, 4));
  geometry.setAttribute('shape', new InstancedBufferAttribute(plan.shapes, 4));
  geometry.instanceCount = plan.count;
  const material = new MeshBasicNodeMaterial();
  material.name = 'river mist';
  material.transparent = true;
  keepSceneVelocity(material);
  material.depthWrite = false;
  material.fog = false;
  material.side = DoubleSide;
  // Flat cards, no depth write: one pass, not three's back-then-front pair (P18.1).
  material.forceSinglePass = true;
  const corner = attribute('position', 'vec3');
  const card = attribute('card', 'vec4');
  const shape = attribute('shape', 'vec4');
  const rangeFade = varying(float(0), 'vMistRange');
  const seed = varying(float(0), 'vMistSeed');
  material.positionNode = Fn(() => {
    const alongDir = vec3(sin(card.w), 0, cos(card.w));
    const acrossDir = vec3(cos(card.w), 0, sin(card.w).negate());
    const p = card.xyz
      .add(acrossDir.mul(corner.x.mul(shape.x).mul(0.5)))
      .add(alongDir.mul(corner.z.mul(shape.y).mul(0.5)));
    const d = length(card.xz.sub(eye.xz));
    rangeFade.assign(float(1).sub(smoothstep(settings.rangeM * 0.75, settings.rangeM, d)));
    seed.assign(shape.z);
    return select(d.lessThan(settings.rangeM), p, card.xyz);
  })();
  material.colorNode = Fn(() => {
    const r = length(vec2(corner.x, corner.z));
    const soft = float(1).sub(smoothstep(0.3, 1, r));
    const q = positionWorld.xz.add(drift).add(seed.mul(97));
    const n = noiseTex(q, settings.noiseScaleM)
      .x.mul(0.65)
      .add(noiseTex(q, settings.noiseScaleM * 0.4, 3).y.mul(0.35));
    const density = smoothstep(0.32, 0.72, n);
    const toEye = positionWorld.sub(cameraPosition);
    const near = smoothstep(settings.nearFadeM * 0.4, settings.nearFadeM, length(toEye));
    const edgeOn = smoothstep(0, settings.edgeOnM, abs(toEye.y));
    const alpha = soft
      .mul(density)
      .mul(near)
      .mul(edgeOn)
      .mul(rangeFade)
      .mul(inputs.amount)
      .mul(settings.opacity);
    return vec4(ambient.mul(settings.ambientGain), alpha);
  })();
  const mesh = new Mesh(geometry, material);
  mesh.name = 'river mist';
  mesh.frustumCulled = false;
  mesh.renderOrder = 12;

  let layers = settings.heightsM.length;
  // Far from the river there's nothing to draw (P10.8). Tested only as the camera moves: by less
  // than `slackM` since the last test, a card that was out of `rangeM + slackM` is still out of
  // `rangeM`.
  const slackM = settings.rangeM / 8;
  let inRange = false;
  let testedX = Number.POSITIVE_INFINITY;
  let testedZ = 0;
  return {
    mesh,
    ambient,
    setLayers(n) {
      layers = Math.max(0, Math.min(settings.heightsM.length, Math.floor(n)));
    },
    update(u) {
      u.camera.updateMatrixWorld();
      eye.value.setFromMatrixPosition(u.camera.matrixWorld);
      drift.value.x -= u.windX * settings.driftMps * u.dtS;
      drift.value.y -= u.windZ * settings.driftMps * u.dtS;
      if (Math.hypot(eye.value.x - testedX, eye.value.z - testedZ) >= slackM) {
        testedX = eye.value.x;
        testedZ = eye.value.z;
        inRange = mistInRange(plan, testedX, testedZ, settings.rangeM + slackM);
      }
      geometry.instanceCount = inRange && inputs.amount.value > 0 ? plan.perLayer * layers : 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
