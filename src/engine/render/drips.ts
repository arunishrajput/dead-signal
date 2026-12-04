/**
 * Drips (ARCHITECTURE §9.4, P7.7): water falling from the eaves of shelters near the camera while
 * the world is wet. The spots sit along each shelter's eaves (P10.5b: the sides and height its
 * roof sheds water from), a little outside them (`planDripSpots`, pure, re-planned when the camera
 * moves on or the shelters change); each lets a drop go once a period
 * (shorter in heavier rain) that falls under gravity to the shelter's floor level as a short
 * streak, lit like a raindrop: the ambient and the packed spot lights.
 */
import {
  attribute,
  cameraPosition,
  cross,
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
  DoubleSide,
  DynamicDrawUsage,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  Mesh,
  MeshBasicNodeMaterial,
  Vector3,
} from 'three/webgpu';
import type { VolumetricLightNodes } from './post/volumetric';
import type { ShelterBox, Shelters } from './shelters';
import { SHELTER_SIDE } from './shelters';
import { packedLightAt } from './tsl/packed-lights';
import { keepSceneVelocity } from './tsl/velocity';

export type DripSettings = {
  /** A spot every `spacingM` along a roof edge, `overhangM` outside the wall. */
  readonly spacingM: number;
  readonly overhangM: number;
  /** Shelters this close to the camera drip (their nearest wall), m. */
  readonly rangeM: number;
  /** Seconds between drops from one spot: barely wet … in a downpour (each a range). */
  readonly periodS: {
    readonly wet: readonly [number, number];
    readonly downpour: readonly [number, number];
  };
  readonly gravityMps2: number;
  /** A drop's width, m, the least it is drawn, pixels, and its streak (exposure, at most). */
  readonly widthM: number;
  readonly minPixels: number;
  readonly exposureS: number;
  readonly maxStreakM: number;
  readonly ambientGain: number;
  readonly lightGain: number;
};

export type DripInputs = {
  /** The share of spots dripping, 0–1 (the game's, from the wetness). */
  readonly amount: UniformNode<'float', number>;
  /** 0 … 1: how fast they drip. */
  readonly rain: UniformNode<'float', number>;
  readonly shelters: Shelters;
  readonly lights?: VolumetricLightNodes;
};

/** Shelters near the camera, nearest first (`planDripSpots`'s scratch; grows, never shrinks). */
const _near: ShelterBox[] = [];

/**
 * Drip spots along the eaves of the shelters within `rangeM` of (x, z), nearest shelter first,
 * into `out` as (x, eave y, z, fall to the floor) quadruples, at most `max`; returns how many.
 * A spot lines a side the shelter says the water runs off (`eaves`, default all four), at its
 * `eaveY` (default its top), `overhangM` outside it; one under another shelter's roof is dry.
 */
export function planDripSpots(
  shelters: Shelters,
  x: number,
  z: number,
  settings: Pick<DripSettings, 'spacingM' | 'overhangM' | 'rangeM'>,
  out: Float32Array,
  max: number,
): number {
  let n = 0;
  const { spacingM, overhangM, rangeM } = settings;
  const edge = (y: number, fall: number, ax: number, az: number, bx: number, bz: number): void => {
    const length = Math.hypot(bx - ax, bz - az);
    const spots = Math.max(1, Math.floor(length / spacingM));
    for (let i = 0; i < spots && n < max; i++) {
      const t = (i + 0.5) / spots;
      const sx = ax + (bx - ax) * t;
      const sz = az + (bz - az) * t;
      // Under another roof (an awning below the eaves, a verandah): no rain reaches it.
      if (shelters.covers(sx, y + 0.01, sz)) continue;
      const o = n * 4;
      out[o] = sx;
      out[o + 1] = y;
      out[o + 2] = sz;
      out[o + 3] = fall;
      n++;
    }
  };
  const near = shelters.nearest(x, z, rangeM, _near, shelters.count);
  for (let k = 0; k < near && n < max; k++) {
    const b = _near[k] as ShelterBox;
    const y = b.eaveY ?? b.max[1];
    const fall = y - b.min[1];
    if (fall <= 0) continue;
    const sides = b.eaves ?? SHELTER_SIDE.all;
    const x0 = b.min[0] - overhangM;
    const x1 = b.max[0] + overhangM;
    const z0 = b.min[2] - overhangM;
    const z1 = b.max[2] + overhangM;
    if (sides & SHELTER_SIDE.minZ) edge(y, fall, x0, z0, x1, z0);
    if (sides & SHELTER_SIDE.maxX) edge(y, fall, x1, z0, x1, z1);
    if (sides & SHELTER_SIDE.maxZ) edge(y, fall, x1, z1, x0, z1);
    if (sides & SHELTER_SIDE.minX) edge(y, fall, x0, z1, x0, z0);
  }
  return n;
}

export type DripUpdate = {
  readonly camera: Camera;
  readonly dtS: number;
  readonly viewportHeightPx: number;
};

export type Drips = {
  readonly mesh: Mesh;
  readonly ambient: UniformNode<'vec3', Vector3>;
  /** Spots dripping now (planned near the camera, up to the tier's). */
  readonly spots: number;
  /** The most spots (the tier's). */
  setCapacity(count: number): void;
  update(u: DripUpdate): void;
  dispose(): void;
};

const _cam = new Vector3();
/** The camera moves this far before the spots are planned again, m. */
const REPLAN_M = 4;

const rand = (salt: number): Node<'float'> => hash(instanceIndex.add(salt * 7919));

export function createDrips(settings: DripSettings, inputs: DripInputs, capacity: number): Drips {
  const time = uniform(0);
  const pixelAngle = uniform(0.001);
  const ambient = uniform(new Vector3(0.02, 0.025, 0.035));
  const data = new Float32Array(capacity * 4);
  const spotAttribute = new InstancedBufferAttribute(data, 4);
  spotAttribute.setUsage(DynamicDrawUsage);
  const geometry = new InstancedBufferGeometry();
  geometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3),
  );
  geometry.setIndex([0, 1, 2, 0, 2, 3]);
  geometry.setAttribute('spot', spotAttribute);
  geometry.instanceCount = 0;
  const material = new MeshBasicNodeMaterial();
  material.name = 'drips';
  material.transparent = true;
  keepSceneVelocity(material);
  material.depthWrite = false;
  material.blending = AdditiveBlending;
  material.fog = false;
  material.side = DoubleSide;
  // Additive, no depth write: one pass, not three's back-then-front pair (P18.1).
  material.forceSinglePass = true;
  const corner = attribute('position', 'vec3');
  const spot = attribute('spot', 'vec4');
  const light = varying(vec3(0), 'vDripLight');
  const g = settings.gravityMps2;
  material.positionNode = Fn(() => {
    const { wet, downpour } = settings.periodS;
    const r = rand(1);
    const period = mix(mix(wet[0], wet[1], r), mix(downpour[0], downpour[1], r), inputs.rain);
    // Seconds since this spot let its drop go; it falls for √(2h/g), then waits.
    const t = fract(time.div(period).add(rand(2))).mul(period);
    const fallS = spot.w.mul(2 / g).sqrt();
    const falling = t.lessThan(fallS);
    const alive = rand(0).lessThan(inputs.amount).and(falling);
    const drop = float(0.5 * g).mul(t.mul(t));
    const head = vec3(spot.x, spot.y.sub(drop), spot.z).toVar();
    const streak = min(t.mul(g).mul(settings.exposureS), settings.maxStreakM);
    const view = head.sub(cameraPosition);
    const distance = max(length(view), 1e-3);
    const side0 = cross(vec3(0, 1, 0), view.div(distance));
    const side = select(length(side0).greaterThan(1e-3), normalize(side0), vec3(1, 0, 0));
    const width = max(settings.widthM, distance.mul(pixelAngle).mul(settings.minPixels));
    let caught: Node<'vec3'> = vec3(ambient.mul(settings.ambientGain));
    if (inputs.lights) caught = caught.add(packedLightAt(inputs.lights, head, settings.lightGain));
    light.assign(select(alive, caught.mul(float(settings.widthM).div(width)), vec3(0)));
    // The streak trails above its head (corner.y 0 at the head, 1 at its tail).
    const offset = vec3(0, corner.y.mul(streak), 0).add(side.mul(corner.x.mul(width).mul(0.5)));
    return select(alive, head.add(offset), head);
  })();
  material.colorNode = Fn(() => {
    const across = float(1).sub(corner.x.mul(corner.x));
    const tail = float(1).sub(smoothstep(0.3, 1, corner.y));
    return vec4(light.mul(across.mul(tail)), 1);
  })();
  const mesh = new Mesh(geometry, material);
  mesh.name = 'drips';
  mesh.frustumCulled = false;
  mesh.renderOrder = 15;

  let limit = capacity;
  let spots = 0;
  let timeS = 0;
  const planned = new Vector3(Number.POSITIVE_INFINITY, 0, 0);
  let plannedVersion = -1;
  const plan = (): void => {
    spots = planDripSpots(inputs.shelters, _cam.x, _cam.z, settings, data, limit);
    spotAttribute.needsUpdate = true;
    planned.copy(_cam);
    plannedVersion = inputs.shelters.version;
  };
  return {
    mesh,
    ambient,
    get spots() {
      return spots;
    },
    setCapacity(count) {
      limit = Math.max(0, Math.min(capacity, Math.floor(count)));
      plannedVersion = -1;
    },
    update(u) {
      u.camera.updateMatrixWorld();
      _cam.setFromMatrixPosition(u.camera.matrixWorld);
      if (
        plannedVersion !== inputs.shelters.version ||
        Math.hypot(_cam.x - planned.x, _cam.z - planned.z) > REPLAN_M
      ) {
        plan();
      }
      timeS += u.dtS;
      time.value = timeS;
      const camera = u.camera as Camera & { fov?: number };
      const fovRad = ((camera.fov ?? 75) * Math.PI) / 180;
      pixelAngle.value = (2 * Math.tan(fovRad / 2)) / Math.max(1, u.viewportHeightPx);
      // Nothing dripping: no draw at all.
      geometry.instanceCount = inputs.amount.value > 0 ? spots : 0;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
