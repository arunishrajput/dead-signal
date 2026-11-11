/**
 * Bone access for procedural animation (P13.5): finds a skinned model's bones by name, remembers
 * their rest pose, and turns them in world space (aim a bone at a point, set a bone's world
 * orientation, rotate it about a world axis) whatever their local frames are. Allocation-free per
 * frame: module-scope scratch only.
 */
import type { Bone, Object3D } from 'three/webgpu';
import { Matrix4, Quaternion, Vector3 } from 'three/webgpu';

export type RigBone = {
  readonly bone: Bone;
  readonly restPosition: Vector3;
  readonly restQuaternion: Quaternion;
};

export type Rig = {
  readonly bones: readonly RigBone[];
  get(name: string): Bone;
  /** Puts every bone back to its rest pose (local transforms). */
  reset(): void;
};

export function createRig(root: Object3D, names: readonly string[]): Rig {
  const byName = new Map<string, RigBone>();
  for (const name of names) {
    if (byName.has(name)) continue;
    const found = root.getObjectByName(name);
    if (!found || !(found as Bone).isBone) throw new Error(`[body] the model has no bone ${name}`);
    const bone = found as Bone;
    byName.set(name, {
      bone,
      restPosition: bone.position.clone(),
      restQuaternion: bone.quaternion.clone(),
    });
  }
  const bones = [...byName.values()];
  return {
    bones,
    get(name) {
      const b = byName.get(name);
      if (!b) throw new Error(`[body] bone ${name} not bound`);
      return b.bone;
    },
    reset() {
      for (const b of bones) {
        b.bone.position.copy(b.restPosition);
        b.bone.quaternion.copy(b.restQuaternion);
      }
    },
  };
}

const _m = new Matrix4();
const _p = new Vector3();
const _s = new Vector3();
const _parentQ = new Quaternion();
const _worldQ = new Quaternion();
const _q = new Quaternion();
const _a = new Vector3();
const _b = new Vector3();

/** The object's world position from its (current) matrixWorld. */
export function worldPos(o: Object3D, out: Vector3): Vector3 {
  return out.setFromMatrixPosition(o.matrixWorld);
}

/** The object's world orientation from its matrixWorld. */
export function worldQuat(o: Object3D, out: Quaternion): Quaternion {
  o.matrixWorld.decompose(_p, out, _s);
  return out;
}

function parentQuat(o: Object3D, out: Quaternion): Quaternion {
  if (o.parent) o.parent.matrixWorld.decompose(_p, out, _s);
  else out.identity();
  return out;
}

/** Sets a bone's local rotation so its world orientation is `q` (parent's matrixWorld current). */
export function setWorldQuat(o: Object3D, q: Quaternion): void {
  parentQuat(o, _parentQ);
  o.quaternion.copy(_parentQ.invert()).multiply(q);
}

/** Rotates a bone by the world-space rotation `q` about its own origin. */
export function rotateWorld(o: Object3D, q: Quaternion): void {
  parentQuat(o, _parentQ);
  _worldQ.copy(_parentQ).multiply(o.quaternion);
  _worldQ.premultiply(q);
  o.quaternion.copy(_parentQ.invert()).multiply(_worldQ);
}

/** Rotates a bone by `angleRad` about a world axis (unit vector). */
export function rotateWorldAxis(o: Object3D, axis: Vector3, angleRad: number): void {
  if (angleRad === 0) return;
  _q.setFromAxisAngle(axis, angleRad);
  rotateWorld(o, _q);
}

/**
 * Turns `bone` about its origin so the point `child` (a world position it currently carries, e.g.
 * its child joint) moves onto the line toward `target`; updates its subtree's matrices.
 */
export function aimBone(bone: Object3D, child: Vector3, target: Vector3): void {
  worldPos(bone, _p);
  _a.copy(child).sub(_p);
  _b.copy(target).sub(_p);
  const la = _a.length();
  const lb = _b.length();
  if (la < 1e-6 || lb < 1e-6) return;
  _a.divideScalar(la);
  _b.divideScalar(lb);
  _q.setFromUnitVectors(_a, _b);
  rotateWorld(bone, _q);
  bone.updateMatrixWorld(true);
}

/** Moves a bone by a world-space offset (parent's matrixWorld current). */
export function translateWorld(o: Object3D, dx: number, dy: number, dz: number): void {
  if (!o.parent) {
    o.position.x += dx;
    o.position.y += dy;
    o.position.z += dz;
    return;
  }
  _m.copy(o.parent.matrixWorld).invert();
  // A direction: transform with the inverse's linear part only.
  _a.set(dx, dy, dz).transformDirection(_m);
  const len = Math.hypot(dx, dy, dz);
  // transformDirection normalises; restore the length in the parent's units.
  o.parent.matrixWorld.decompose(_p, _worldQ, _s);
  o.position.addScaledVector(_a, len / (_s.x || 1));
}
