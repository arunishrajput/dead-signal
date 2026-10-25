import type { TerrainChunkData } from '@engine/procgen';
import { MeshBasicNodeMaterial } from 'three/webgpu';
import { describe, expect, it, vi } from 'vitest';
import { createTerrainMeshes } from './terrain-meshes';

/** A minimal 2 × 2-cell chunk (side 3) with a 4 m skirt, heights 10–12. */
function chunk(cx: number, cz: number, lod = 0): TerrainChunkData {
  const side = 3;
  const grid = side * side;
  const positions = new Float32Array((grid + 4 * side) * 3);
  for (let j = 0; j < side; j++) {
    for (let i = 0; i < side; i++) {
      const v = (i + j * side) * 3;
      positions.set([i * 32, 10 + ((i + j) % 3), j * 32], v);
    }
  }
  // First skirt vertex hangs 4 m under vertex 0.
  positions.set([0, 6, 0], grid * 3);
  return {
    cx,
    cz,
    lod,
    originX: -1024 + cx * 64,
    originZ: -1024 + cz * 64,
    side,
    positions,
    normals: new Float32Array(positions.length),
    ground: new Uint8Array((positions.length / 3) * 4),
    indices: new Uint16Array([0, 3, 1, 1, 3, 4]),
    minY: 10,
    maxY: 12,
    colliderHeights: null,
    scatter: null,
    buildMs: 0,
    scatterMs: 0,
  };
}

describe('createTerrainMeshes', () => {
  const material = new MeshBasicNodeMaterial();

  it('places one static mesh per chunk at its corner, bounded by its heights and skirt', () => {
    const meshes = createTerrainMeshes(() => material, 32);
    meshes.set(chunk(3, 5));
    expect(meshes.count).toBe(1);
    const [mesh] = meshes.group.children;
    if (!mesh || !('geometry' in mesh)) throw new Error('no mesh');
    expect(mesh.position.toArray()).toEqual([-1024 + 192, 0, -1024 + 320]);
    expect(mesh.matrixAutoUpdate).toBe(false);
    expect(mesh.userData.lod).toBe(0);
    const box = (
      mesh as { geometry: { boundingBox: { min: { y: number }; max: { x: number; y: number } } } }
    ).geometry.boundingBox;
    expect(box.min.y).toBeCloseTo(10 - 4, 6);
    expect(box.max.y).toBe(12);
    expect(box.max.x).toBe(64);
    expect(meshes.triangles()).toBe(2);
  });

  it('replaces a chunk’s geometry in place, disposing the old one', () => {
    const far = new MeshBasicNodeMaterial();
    const meshes = createTerrainMeshes((lod) => (lod === 0 ? material : far), 32);
    meshes.set(chunk(1, 1, 0));
    const mesh = meshes.group.children[0] as unknown as {
      geometry: { dispose(): void };
      userData: { lod: number };
    };
    const old = mesh.geometry;
    const dispose = vi.spyOn(old, 'dispose');
    meshes.set(chunk(1, 1, 2));
    expect(meshes.count).toBe(1);
    expect(meshes.group.children[0]).toBe(mesh);
    expect(dispose).toHaveBeenCalledOnce();
    expect(mesh.geometry).not.toBe(old);
    expect(mesh.userData.lod).toBe(2);
    expect((mesh as unknown as { material: unknown }).material).toBe(far);
  });

  it('removes and disposes chunks, alone or all at once', () => {
    const meshes = createTerrainMeshes(() => material, 32);
    meshes.set(chunk(0, 0));
    meshes.set(chunk(0, 1));
    meshes.set(chunk(2, 0));
    meshes.remove(0, 1);
    meshes.remove(9, 9);
    expect(meshes.count).toBe(2);
    expect(meshes.group.children).toHaveLength(2);
    meshes.dispose();
    expect(meshes.count).toBe(0);
    expect(meshes.group.children).toHaveLength(0);
  });
});
