import { BUILDINGS_TUNING } from '@content/tuning/buildings';
import { PROTECTION_TUNING } from '@content/tuning/protections';
import type { LightManager, LocalLight } from '@engine/render/light-manager';
import { kelvinToLinear } from '@game/world/poi-interiors';
import { uniform, vec3, vec4 } from 'three/tsl';
import type { Object3D } from 'three/webgpu';
import {
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  MeshStandardNodeMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three/webgpu';

const T = PROTECTION_TUNING;
const _q = new Quaternion();
const _x = new Vector3(1, 0, 0);
const _n = new Vector3();

/** A diya's flame: a small glowing teardrop and its lamp in the pool (P11.9). */
export type DiyaFlame = {
  readonly mesh: Mesh;
  /** Lit: the lamp joins the pool and the flame shows; out: both go. */
  setLit(lit: boolean): void;
  /** Follows the lamp's flicker. */
  update(): void;
  dispose(): void;
};

/** A diya's flame over (x, y, z), its light hung above it pointing down (the warm floor pool). */
export function createDiyaFlame(
  lights: LightManager,
  x: number,
  y: number,
  z: number,
  seed: number,
): DiyaFlame {
  const preset = BUILDINGS_TUNING.interiors.lamps['oil-lamp'];
  const [r, g, b] = kelvinToLinear(preset.kelvin);
  const level = uniform(0);
  const material = new MeshBasicNodeMaterial();
  material.colorNode = vec4(vec3(r, g, b).mul(level.mul(T.diya.flameGlow)), 1);
  material.fog = false;
  const geometry = new SphereGeometry(0.008, 10, 8);
  geometry.scale(1, 2.2, 1);
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y + T.diya.flameRiseM, z);
  mesh.castShadow = false;
  mesh.visible = false;
  let lamp: LocalLight | null = null;
  const def = {
    position: [x, y + T.diya.lightRiseM, z] as const,
    direction: [0, -1, 0] as const,
    color: [r, g, b] as const,
    intensity: preset.candela,
    rangeM: preset.rangeM,
    angle: Math.min(preset.angleDeg, 90) * (Math.PI / 180),
    penumbra: preset.penumbra,
    shadow: false,
    // A light of the player's own making: kept before streetlights when slots are short.
    priority: 3,
    flicker: { kind: 'buzz', depth: preset.flicker.depth[1], hz: preset.flicker.hz } as const,
    seed,
  };
  return {
    mesh,
    setLit(lit) {
      if (lit && !lamp) lamp = lights.add(def);
      if (!lit && lamp) {
        lamp.remove();
        lamp = null;
      }
      mesh.visible = lit;
      if (!lit) level.value = 0;
    },
    update() {
      level.value = lamp ? lamp.level : 0;
    },
    dispose() {
      lamp?.remove();
      lamp = null;
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/** A salt line on the ground: a low white strip from a to b at height y. */
export function createSaltStrip(): {
  mesh: Mesh;
  set(ax: number, az: number, bx: number, bz: number, y: number): void;
  dispose(): void;
} {
  const geometry = new BoxGeometry(1, 0.012, T.salt.widthM);
  const material = new MeshStandardNodeMaterial();
  material.color = new Color('#e9e6dc');
  material.roughness = 1;
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  return {
    mesh,
    set(ax, az, bx, bz, y) {
      const len = Math.max(0.001, Math.hypot(bx - ax, bz - az));
      mesh.position.set((ax + bx) / 2, y + 0.006, (az + bz) / 2);
      mesh.rotation.set(0, -Math.atan2(bz - az, bx - ax), 0);
      mesh.scale.set(len, 1, 1);
    },
    dispose() {
      mesh.removeFromParent();
      geometry.dispose();
      material.dispose();
    },
  };
}

/**
 * Places a nail model (lying along +x, head at −x) driven into a surface at `hit` along its
 * normal: the point in, the head standing proud by a centimetre and a half.
 */
export function driveNail(model: Object3D, hit: Vector3, normal: Vector3): void {
  _n.copy(normal).normalize();
  // +x (the point) goes into the surface: along −normal.
  _q.setFromUnitVectors(_x, _n.clone().negate());
  model.quaternion.copy(_q);
  // The head (local x −0.056, y 0.008) ends up at hit + 0.015 n.
  model.position.copy(hit).addScaledVector(_n, 0.015 - 0.056);
  model.updateMatrixWorld();
}

/** A group for what the player places (added to the scene once). */
export function createPlacedRoot(): Group {
  const root = new Group();
  root.name = 'protections';
  return root;
}
