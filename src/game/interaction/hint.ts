import type { InteractionTuning } from '@content/tuning/interaction';
import {
  abs,
  dot,
  float,
  normalLocal,
  normalView,
  positionLocal,
  positionViewDirection,
  uniform,
  vec3,
  vec4,
} from 'three/tsl';
import type { Object3D } from 'three/webgpu';
import {
  AddEquation,
  BufferAttribute,
  BufferGeometry,
  CustomBlending,
  DstColorFactor,
  Group,
  Mesh,
  MeshBasicNodeMaterial,
  OneFactor,
  ZeroFactor,
} from 'three/webgpu';

/** The most meshes one hint covers (a model's parts). */
const MAX_PARTS = 8;

/** The focus hint (GDD §11 "subtle", no outlines): a breathing warm lift over a mesh's own shape. */
export type FocusHint = {
  /** Add it to the scene once. */
  readonly root: Group;
  /** What it covers now (its meshes), or null: hidden. Call every frame: it follows the target. */
  show(target: Object3D | null): void;
  /** The breath, from the simulation's clock. */
  breathe(elapsedS: number): void;
  readonly parts: number;
  dispose(): void;
};

/**
 * One shell per mesh of the focused thing (ARCHITECTURE §14): its geometry pushed out a few
 * millimetres along its normals, brightening what is drawn under it by a warm share, faint face-on
 * and strongest at the edges (fill + (1 − fill)(1 − |n·v|)^p), breathing slowly. It multiplies
 * the surface's own light (dst × (1 + hint)), so a thing in darkness stays dark: the torch finds
 * it, the hint never lights it. Drawn after the opaque pass (transparent), no depth write, no
 * shadows: one draw call per part, and only while something with a mesh of its own has focus.
 */
export function createFocusHint(tuning: InteractionTuning['hint']): FocusHint {
  const breath = uniform(1);
  const [r, g, b] = tuning.color;
  // Face-on `fill`, rising to 1 at the silhouette.
  const rim = float(1)
    .sub(abs(dot(normalView, positionViewDirection)))
    .pow(tuning.power)
    .mul(1 - tuning.fill)
    .add(tuning.fill);
  const material = new MeshBasicNodeMaterial();
  material.transparent = true;
  material.depthWrite = false;
  // dst + src × dst: the surface brightened by the hint's share, its alpha kept.
  material.blending = CustomBlending;
  material.blendEquation = AddEquation;
  material.blendSrc = DstColorFactor;
  material.blendDst = OneFactor;
  material.blendEquationAlpha = AddEquation;
  material.blendSrcAlpha = ZeroFactor;
  material.blendDstAlpha = OneFactor;
  material.positionNode = positionLocal.add(normalLocal.mul(tuning.inflateM));
  material.colorNode = vec4(vec3(r, g, b).mul(rim.mul(breath).mul(tuning.strength)), 1);
  material.fog = false;

  const root = new Group();
  root.name = 'focus-hint';
  const placeholder = new BufferGeometry();
  const meshes: Mesh[] = [];
  for (let i = 0; i < MAX_PARTS; i++) {
    const mesh = new Mesh(placeholder, material);
    mesh.matrixAutoUpdate = false;
    mesh.matrixWorldAutoUpdate = false;
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.visible = false;
    mesh.renderOrder = 10;
    meshes.push(mesh);
    root.add(mesh);
  }
  // Until the first `show` (play starts), part 0 draws a degenerate triangle so the shader warm-up
  // compiles the hint's pipeline behind the loading screen, not on the first focus.
  const warm = new BufferGeometry();
  warm.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
  warm.setAttribute(
    'normal',
    new BufferAttribute(new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), 3),
  );
  warm.setIndex(new BufferAttribute(new Uint16Array([0, 1, 2]), 1));
  const first = meshes[0] as Mesh;
  first.geometry = warm;
  first.visible = true;
  let parts = 0;

  const cover = (object: Object3D): void => {
    if (parts >= MAX_PARTS) return;
    if (object instanceof Mesh && object.visible && object.geometry.hasAttribute('normal')) {
      const hint = meshes[parts] as Mesh;
      hint.geometry = object.geometry;
      hint.matrixWorld.copy(object.matrixWorld);
      hint.visible = true;
      parts++;
    }
    for (const child of object.children) cover(child);
  };

  return {
    root,
    show(target) {
      parts = 0;
      if (target) {
        // This frame's pose (a door mid-swing), not the last render's.
        target.updateWorldMatrix(true, true);
        cover(target);
      }
      for (let i = parts; i < MAX_PARTS; i++) {
        const mesh = meshes[i] as Mesh;
        if (!mesh.visible) continue;
        mesh.visible = false;
        mesh.geometry = placeholder;
      }
    },
    breathe(elapsedS) {
      const wave = 0.5 + 0.5 * Math.sin(elapsedS * tuning.pulseHz * Math.PI * 2);
      breath.value = 1 - tuning.pulseDepth * wave;
    },
    get parts() {
      return parts;
    },
    dispose() {
      root.removeFromParent();
      material.dispose();
      placeholder.dispose();
      warm.dispose();
    },
  };
}
