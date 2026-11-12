import { RENDER_LAYERS } from '@engine/render/layers';
import { color, float } from 'three/tsl';
import type { BufferGeometry } from 'three/webgpu';
import {
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardNodeMaterial,
  SphereGeometry,
} from 'three/webgpu';

export type ApparitionFigure = 'sharda' | 'child' | 'shade';

/**
 * The apparitions' figures (P14.3, GDD §8.6): silhouettes, never fully lit. Sharda, a woman in a
 * sari (the drape a long cone, the pallu over her head); a child in a school uniform (shorts,
 * a satchel's strap); a shade, a Listener's slumped standing shape. One near-black, rough
 * material; a few primitives each (≤ 4 draws a figure, no shadows). Built once, hidden.
 */
export function createApparitionFigures(): {
  readonly groups: Readonly<Record<ApparitionFigure, Group>>;
  dispose(): void;
} {
  const material = new MeshStandardNodeMaterial();
  material.colorNode = color(0x0a0a0b);
  material.roughnessNode = float(0.95);
  const geometries: BufferGeometry[] = [];
  const part = (g: BufferGeometry, x: number, y: number, z: number, tilt = 0): Mesh => {
    geometries.push(g);
    const mesh = new Mesh(g, material);
    mesh.position.set(x, y, z);
    mesh.rotation.x = tilt;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.layers.set(RENDER_LAYERS.detail);
    return mesh;
  };
  const figure = (name: string, meshes: Mesh[], scale = 1): Group => {
    const g = new Group();
    g.name = `apparition:${name}`;
    for (const m of meshes) g.add(m);
    g.scale.setScalar(scale);
    g.visible = false;
    return g;
  };

  const sharda = figure('sharda', [
    // The sari: narrow at the waist, falling wide to the ground.
    part(new ConeGeometry(0.34, 1.05, 10, 1, true), 0, 0.52, 0),
    part(new CylinderGeometry(0.15, 0.18, 0.55, 8), 0, 1.25, 0),
    // The pallu over her head, the face in its shadow.
    part(new SphereGeometry(0.13, 10, 8), 0, 1.6, 0.01),
    part(new CylinderGeometry(0.15, 0.2, 0.42, 8), 0, 1.42, 0.03),
  ]);
  const child = figure('child', [
    part(new CapsuleGeometry(0.07, 0.42, 3, 6), -0.08, 0.3, 0),
    part(new CapsuleGeometry(0.07, 0.42, 3, 6), 0.08, 0.3, 0),
    part(new CapsuleGeometry(0.16, 0.38, 4, 8), 0, 0.85, 0),
    part(new SphereGeometry(0.12, 10, 8), 0, 1.22, 0),
  ]);
  const shade = figure('shade', [
    part(new CapsuleGeometry(0.2, 0.95, 4, 8), 0, 0.75, -0.05, -0.18),
    part(new SphereGeometry(0.12, 10, 8), 0, 1.38, -0.22),
  ]);
  return {
    groups: { sharda, child, shade },
    dispose: () => {
      for (const g of geometries) g.dispose();
      material.dispose();
    },
  };
}
