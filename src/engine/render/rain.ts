/**
 * Rain (ARCHITECTURE §9.4, P7.4): streaks falling through a box that follows the camera, and
 * splashes where they land.
 * - **Drops** are stateless: each is a hash of its instance index, offset by how far the rain has
 *   fallen and drifted (accumulated on the CPU, so speed and wind can change without a jump) and
 *   wrapped into the box round the camera, so they stay put in the world as the camera moves. A
 *   quad per drop, stretched along its velocity relative to the camera over a camera exposure
 *   (motion streaks), at least `minPixels` wide (thinner drops fade instead of flickering). The
 *   same on WebGPU and WebGL: there is no state to simulate, so compute would add nothing.
 * - **Shelters** (roofs, interiors) are boxes: a drop over a shelter's footprint and below its top
 *   collapses, so it never rains indoors; the nearest few are packed into uniforms each frame.
 * - **Splashes** are a small pool spawned on the CPU where a ray from above lands (`groundAt`: the
 *   physics world, so they land on roofs, not inside), each an expanding ring.
 * Drops and splashes are additive, lit by an ambient tint and by the volumetric light's packed
 * lights (rain glints in the torch beam and under the lamps), and fade in the fog.
 */
import {
  attribute,
  cameraPosition,
  cross,
  dot,
  Fn,
  float,
  hash,
  If,
  instanceIndex,
  int,
  Loop,
  length,
  max,
  min,
  mix,
  normalize,
  pow,
  saturate,
  select,
  smoothstep,
  uniform,
  uniformArray,
  varying,
  vec2,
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
  Vector2,
  Vector3,
  Vector4,
} from 'three/webgpu';
import type { VolumetricLightNodes } from './post/volumetric';
import type { FogUniforms } from './tsl/fog';
import { fogFactorNode } from './tsl/fog';

export type RainSettings = {
  /** The box of rain round the camera, m (x, y, z). */
  readonly boxM: readonly [number, number, number];
  /** Fall speed of drizzle and of a downpour (interpolated by intensity), m/s. */
  readonly speedMps: readonly [number, number];
  /** A drop's width, m, and the least it is drawn, pixels. */
  readonly widthM: number;
  readonly minPixels: number;
  /** The streak's length: its speed relative to the camera × this exposure, s, at most `maxM`. */
  readonly exposureS: number;
  readonly maxStreakM: number;
  /** Brightness of a drop in the ambient light, and how much a lamp or the torch lights it. */
  readonly ambientGain: number;
  readonly lightGain: number;
  /** Shelters packed each frame (nearest first in registration order, within `shelterRangeM`). */
  readonly maxShelters: number;
  readonly shelterRangeM: number;
  readonly splash: {
    /** Splashes a second at full rain, within `radiusM` of the camera. */
    readonly perSecond: number;
    readonly radiusM: number;
    readonly lifeS: number;
    /** The ring's final radius, m, and brightness. */
    readonly sizeM: number;
    readonly gain: number;
  };
};

/** A box it doesn't rain in (a roof over it): world min and max corners. */
export type ShelterBox = {
  readonly min: readonly [number, number, number];
  readonly max: readonly [number, number, number];
};

export type Shelters = {
  /** Adds a shelter; returns its remover. */
  add(box: ShelterBox): () => void;
  /** Whether (x, y, z) is under a shelter's roof (over its footprint, below its top). */
  covers(x: number, y: number, z: number): boolean;
  readonly count: number;
  /** Calls `fn` for each shelter (no allocation). */
  forEach(fn: (box: ShelterBox) => void): void;
};

export function createShelters(): Shelters {
  const boxes: ShelterBox[] = [];
  return {
    add(box) {
      boxes.push(box);
      return () => {
        const i = boxes.indexOf(box);
        if (i >= 0) boxes.splice(i, 1);
      };
    },
    covers(x, y, z) {
      for (const b of boxes) {
        if (x >= b.min[0] && x <= b.max[0] && z >= b.min[2] && z <= b.max[2] && y <= b.max[1]) {
          return true;
        }
      }
      return false;
    },
    get count() {
      return boxes.length;
    },
    forEach(fn) {
      for (const b of boxes) fn(b);
    },
  };
}

export type RainInputs = {
  /** 0 dry … 1 a downpour (the weather's). */
  readonly intensity: UniformNode<'float', number>;
  readonly shelters: Shelters;
  /** Lights that make drops glint (the volumetric light's packed lights). */
  readonly lights?: VolumetricLightNodes;
  /** Distant drops fade in it. */
  readonly fog?: FogUniforms;
};

export type RainUpdate = {
  readonly camera: Camera;
  readonly dtS: number;
  /** The wind's drift, m/s (x, z). */
  readonly windX: number;
  readonly windZ: number;
  /** Where a drop falling at (x, z) from `fromY` lands, or null (nothing below). */
  readonly groundAt: (x: number, z: number, fromY: number) => number | null;
  /** Random numbers in [0, 1) (seeded by the caller for tests). */
  readonly random: () => number;
  /** The view's height in pixels (the least streak width is in pixels). */
  readonly viewportHeightPx: number;
};

export type Rain = {
  readonly drops: Mesh;
  readonly splashes: Mesh;
  /** Linear RGB the drops catch from the sky (set by the game each frame). */
  readonly ambient: UniformNode<'vec3', Vector3>;
  /** Drops (at full rain) and splash slots: the tier's. */
  setCounts(drops: number, splashes: number): void;
  /** Advances the fall, drift and splashes; packs the shelters near the camera. */
  update(u: RainUpdate): void;
  stats(): { drops: number; active: number; splashes: number; shelters: number };
  dispose(): void;
};

const _cam = new Vector3();
const _velocity = new Vector3();

/** Linear in [0, 1) per (index, salt): three's `hash` of a spread seed. */
const rand = (salt: number): Node<'float'> => hash(instanceIndex.add(salt * 7919));

export function createRain(
  settings: RainSettings,
  inputs: RainInputs,
  capacity: { readonly drops: number; readonly splashes: number },
): Rain {
  const { shelters } = inputs;
  const box = uniform(new Vector3(...settings.boxM));
  const eye = uniform(new Vector3());
  /** How far the rain has fallen (y) and drifted (x, z) since it started, m. */
  const travel = uniform(new Vector3());
  const speed = uniform(settings.speedMps[1]);
  const wind = uniform(new Vector2());
  const cameraVelocity = uniform(new Vector3());
  const pixelAngle = uniform(0.001);
  const time = uniform(0);
  const ambient = uniform(new Vector3(0.02, 0.025, 0.035));
  const shelterMin = Array.from({ length: settings.maxShelters }, () => new Vector4());
  const shelterMax = Array.from({ length: settings.maxShelters }, () => new Vector4());
  const shelterMinNode = uniformArray(shelterMin, 'vec4');
  const shelterMaxNode = uniformArray(shelterMax, 'vec4');
  const shelterCount = uniform(0, 'int');

  /** Whether `p` is under a packed shelter. */
  const sheltered = (p: Node<'vec3'>): Node<'float'> => {
    const hit = float(0).toVar();
    Loop({ start: int(0), end: shelterCount, type: 'int', condition: '<' }, ({ i }) => {
      const lo = shelterMinNode.element(i) as unknown as Node<'vec4'>;
      const hi = shelterMaxNode.element(i) as unknown as Node<'vec4'>;
      const inX = p.x.greaterThanEqual(lo.x).and(p.x.lessThanEqual(hi.x));
      const inZ = p.z.greaterThanEqual(lo.z).and(p.z.lessThanEqual(hi.z));
      If(inX.and(inZ).and(p.y.lessThanEqual(hi.y)), () => {
        hit.assign(1);
      });
    });
    return hit;
  };

  /** Ambient plus the packed lights at `p` (spot cone × inverse square, three's range window). */
  const lightAt = (p: Node<'vec3'>): Node<'vec3'> => {
    const sum = vec3(ambient.mul(settings.ambientGain)).toVar();
    const lights = inputs.lights;
    if (lights) {
      Loop({ start: int(0), end: lights.count, type: 'int', condition: '<' }, ({ i }) => {
        const { posRange, dirCos, colorCos } = lights.element(i);
        const toLight = posRange.xyz.sub(p);
        const d2 = dot(toLight, toLight);
        const l = toLight.div(max(d2, 1e-6).sqrt());
        const cone = smoothstep(dirCos.w, colorCos.w, dot(l.negate(), dirCos.xyz));
        const range2 = posRange.w.mul(posRange.w);
        const fade = pow(saturate(float(1).sub(pow(d2.div(range2), 2))), 2);
        sum.addAssign(colorCos.xyz.mul(cone.mul(fade).div(max(d2, 1)).mul(settings.lightGain)));
      });
    }
    return sum;
  };

  const fogFade = (p: Node<'vec3'>): Node<'float'> =>
    inputs.fog ? float(1).sub(fogFactorNode(inputs.fog, cameraPosition, p)) : float(1);

  // --- Drops: one quad each, `corner` (across −1…1, along 0…1).
  const dropGeometry = new InstancedBufferGeometry();
  dropGeometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3),
  );
  dropGeometry.setIndex([0, 1, 2, 0, 2, 3]);
  dropGeometry.instanceCount = capacity.drops;
  const dropMaterial = new MeshBasicNodeMaterial();
  dropMaterial.name = 'rain drops';
  dropMaterial.transparent = true;
  dropMaterial.depthWrite = false;
  dropMaterial.blending = AdditiveBlending;
  dropMaterial.fog = false;
  // The streak's side comes from a cross product: its winding depends on the view.
  dropMaterial.side = DoubleSide;
  const corner = attribute('position', 'vec3');
  const dropLight = varying(vec3(0), 'vRainLight');
  const dropFade = varying(float(0), 'vRainFade');
  dropMaterial.positionNode = Fn(() => {
    const fall = float(0.85).add(rand(3).mul(0.3));
    const seed = vec3(rand(0), rand(1), rand(2)).mul(box);
    // Rain space: hashed spots moved by the fall and drift, wrapped round the camera.
    const moved = seed.add(vec3(travel.x, travel.y.mul(fall), travel.z));
    const rel = moved.sub(eye).div(box).fract().sub(0.5);
    const p = eye.add(rel.mul(box)).toVar();
    // Rain intensity thins the drops; shelters take theirs.
    const alive = rand(4).lessThan(inputs.intensity).and(sheltered(p).lessThan(0.5));
    // The streak: the drop's velocity relative to the camera over the exposure.
    const velocity = vec3(wind.x, speed.mul(fall).negate(), wind.y).sub(cameraVelocity);
    const speedRel = length(velocity);
    const along = velocity.div(max(speedRel, 1e-3));
    const streak = min(speedRel.mul(settings.exposureS), settings.maxStreakM);
    const view = p.sub(cameraPosition);
    const distance = length(view);
    const side0 = cross(along, view.div(max(distance, 1e-3)));
    const side = select(length(side0).greaterThan(1e-3), normalize(side0), vec3(1, 0, 0));
    const width = max(settings.widthM, distance.mul(pixelAngle).mul(settings.minPixels));
    dropLight.assign(lightAt(p));
    // Thinner than drawn: dimmer (as much light spread wider); and the fog.
    dropFade.assign(select(alive, float(settings.widthM).div(width).mul(fogFade(p)), float(0)));
    const offset = along
      .mul(corner.y.sub(0.5).mul(streak))
      .add(side.mul(corner.x.mul(width).mul(0.5)));
    return select(alive, p.add(offset), p);
  })();
  dropMaterial.colorNode = Fn(() => {
    const across = float(1).sub(corner.x.mul(corner.x));
    const ends = smoothstep(0, 0.25, corner.y).mul(float(1).sub(smoothstep(0.6, 1, corner.y)));
    return vec4(dropLight.mul(across.mul(ends).mul(dropFade)), 1);
  })();
  const drops = new Mesh(dropGeometry, dropMaterial);
  drops.name = 'rain drops';
  drops.frustumCulled = false;
  drops.renderOrder = 15;

  // --- Splashes: a flat quad each, from a pool of (x, y, z, start time).
  const splashData = new Float32Array(capacity.splashes * 4).fill(-1000);
  const splashAttribute = new InstancedBufferAttribute(splashData, 4);
  splashAttribute.setUsage(DynamicDrawUsage);
  const splashGeometry = new InstancedBufferGeometry();
  splashGeometry.setAttribute(
    'position',
    new BufferAttribute(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1]), 3),
  );
  splashGeometry.setIndex([0, 2, 1, 0, 3, 2]);
  splashGeometry.setAttribute('splash', splashAttribute);
  splashGeometry.instanceCount = capacity.splashes;
  const splashMaterial = new MeshBasicNodeMaterial();
  splashMaterial.name = 'rain splashes';
  splashMaterial.transparent = true;
  splashMaterial.depthWrite = false;
  splashMaterial.blending = AdditiveBlending;
  splashMaterial.fog = false;
  splashMaterial.side = DoubleSide;
  const splash = attribute('splash', 'vec4');
  const quad = attribute('position', 'vec3');
  const splashAge = varying(float(0), 'vSplashAge');
  const splashLight = varying(vec3(0), 'vSplashLight');
  splashMaterial.positionNode = Fn(() => {
    const age = time.sub(splash.w).div(settings.splash.lifeS);
    splashAge.assign(age);
    const live = age.greaterThanEqual(0).and(age.lessThan(1));
    const radius = mix(0.25, 1, age).mul(settings.splash.sizeM);
    const p = splash.xyz.add(vec3(0, 0.02, 0));
    splashLight.assign(lightAt(p).mul(fogFade(p)));
    return select(live, p.add(vec3(quad.x, 0, quad.z).mul(radius)), p);
  })();
  splashMaterial.colorNode = Fn(() => {
    const r = length(vec2(quad.x, quad.z));
    const t = saturate(splashAge);
    // A thin ring thinning out as it grows, gone by the end of its life.
    const ring = smoothstep(0.55, 0.8, r).mul(float(1).sub(smoothstep(0.85, 1, r)));
    const fadeOut = pow(float(1).sub(t), 2);
    return vec4(splashLight.mul(ring.mul(fadeOut).mul(settings.splash.gain)), 1);
  })();
  const splashes = new Mesh(splashGeometry, splashMaterial);
  splashes.name = 'rain splashes';
  splashes.frustumCulled = false;
  splashes.renderOrder = 14;

  let dropCount = capacity.drops;
  let splashCount = capacity.splashes;
  let next = 0;
  let owed = 0;
  let timeS = 0;
  const previousEye = new Vector3();
  let hasPrevious = false;

  const packShelters = (x: number, z: number): void => {
    let n = 0;
    const range = settings.shelterRangeM;
    shelters.forEach((b) => {
      if (n >= settings.maxShelters) return;
      const dx = Math.max(b.min[0] - x, 0, x - b.max[0]);
      const dz = Math.max(b.min[2] - z, 0, z - b.max[2]);
      if (dx > range || dz > range) return;
      (shelterMin[n] as Vector4).set(b.min[0], b.min[1], b.min[2], 0);
      (shelterMax[n] as Vector4).set(b.max[0], b.max[1], b.max[2], 0);
      n++;
    });
    shelterCount.value = n;
  };

  return {
    drops,
    splashes,
    ambient,
    setCounts(nextDrops, nextSplashes) {
      dropCount = Math.min(capacity.drops, nextDrops);
      splashCount = Math.min(capacity.splashes, nextSplashes);
      dropGeometry.instanceCount = dropCount;
      splashGeometry.instanceCount = splashCount;
      next %= Math.max(1, splashCount);
    },
    update(u) {
      const { camera, dtS } = u;
      camera.updateMatrixWorld();
      _cam.setFromMatrixPosition(camera.matrixWorld);
      eye.value.copy(_cam);
      if (hasPrevious && dtS > 0) {
        _velocity.subVectors(_cam, previousEye).divideScalar(dtS);
        // A teleport isn't motion.
        if (_velocity.lengthSq() > 40 * 40) _velocity.set(0, 0, 0);
        cameraVelocity.value.lerp(_velocity, Math.min(1, dtS * 12));
      }
      previousEye.copy(_cam);
      hasPrevious = true;
      const intensity = inputs.intensity.value;
      const [drizzle, downpour] = settings.speedMps;
      speed.value = drizzle + (downpour - drizzle) * Math.sqrt(intensity);
      wind.value.set(u.windX, u.windZ);
      travel.value.x += u.windX * dtS;
      travel.value.z += u.windZ * dtS;
      travel.value.y -= speed.value * dtS;
      timeS += dtS;
      time.value = timeS;
      const fovRad = 'fov' in camera ? ((camera.fov as number) * Math.PI) / 180 : 1.3;
      pixelAngle.value = (2 * Math.tan(fovRad / 2)) / Math.max(1, u.viewportHeightPx);
      packShelters(_cam.x, _cam.z);
      // Splashes: spawned at a rate by intensity, where a drop from the top of the box lands.
      if (splashCount === 0 || intensity <= 0 || dtS <= 0) return;
      owed += settings.splash.perSecond * intensity * dtS;
      const fromY = _cam.y + settings.boxM[1] / 2;
      let tries = Math.min(Math.floor(owed), splashCount);
      owed -= Math.floor(owed);
      while (tries-- > 0) {
        const a = u.random() * Math.PI * 2;
        const r = Math.sqrt(u.random()) * settings.splash.radiusM;
        const x = _cam.x + Math.cos(a) * r;
        const z = _cam.z + Math.sin(a) * r;
        const y = u.groundAt(x, z, fromY);
        if (y === null || shelters.covers(x, y + 0.05, z)) continue;
        const o = next * 4;
        splashData[o] = x;
        splashData[o + 1] = y;
        splashData[o + 2] = z;
        // Started a little in the past: their lifetimes stagger.
        splashData[o + 3] = timeS - u.random() * dtS;
        next = (next + 1) % splashCount;
        splashAttribute.needsUpdate = true;
      }
    },
    stats() {
      let alive = 0;
      for (let i = 0; i < splashCount; i++) {
        const age = timeS - (splashData[i * 4 + 3] as number);
        if (age >= 0 && age < settings.splash.lifeS) alive++;
      }
      return {
        drops: dropCount,
        active: Math.round(dropCount * inputs.intensity.value),
        splashes: alive,
        shelters: shelterCount.value,
      };
    },
    dispose() {
      dropGeometry.dispose();
      dropMaterial.dispose();
      splashGeometry.dispose();
      splashMaterial.dispose();
    },
  };
}
