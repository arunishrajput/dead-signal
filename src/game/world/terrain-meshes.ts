import type { TerrainChunkData } from '@engine/procgen';
import type { Material } from 'three/webgpu';
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, Sphere, Vector3 } from 'three/webgpu';

/**
 * The terrain's chunk meshes (ARCHITECTURE §10.2): one mesh per chunk under one group, sharing the
 * terrain materials (one per LOD, from `materialFor`), rebuilt in place when a chunk's LOD changes. Geometry comes straight from
 * worker data (no copies); bounds come from the data's height range, so nothing is recomputed.
 * Chunks are culled by three's frustum test on those bounds.
 */
export type TerrainMeshes = {
  readonly group: Group;
  /** Shows a chunk's data, replacing (and disposing) what it showed. */
  set(data: TerrainChunkData): void;
  remove(cx: number, cz: number): void;
  /** Re-asks `materialFor` for every mesh (the quality tier changed). */
  refreshMaterials(): void;
  readonly count: number;
  /** Triangles across all chunk meshes (before culling). */
  triangles(): number;
  dispose(): void;
};

type Entry = { readonly mesh: Mesh; triangles: number };

const _min = new Vector3();
const _max = new Vector3();

export function createTerrainMeshes(
  materialFor: (lod: number) => Material,
  chunksPerSide: number,
): TerrainMeshes {
  const group = new Group();
  group.name = 'terrain';
  const entries = new Map<number, Entry>();
  const key = (cx: number, cz: number): number => cz * chunksPerSide + cx;

  return {
    group,
    set(data) {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new BufferAttribute(data.positions, 3));
      geometry.setAttribute('normal', new BufferAttribute(data.normals, 3));
      geometry.setAttribute('ground', new BufferAttribute(data.ground, 4, true));
      geometry.setIndex(new BufferAttribute(data.indices, 1));
      // Local x and z span the chunk; y spans the heights and the skirts below them. The first
      // skirt vertex hangs under vertex 0, which gives the skirt depth.
      const sizeX = data.positions[(data.side - 1) * 3] ?? 0;
      const skirtDepth =
        (data.positions[1] ?? 0) - (data.positions[data.side * data.side * 3 + 1] ?? 0);
      _min.set(0, data.minY - skirtDepth, 0);
      _max.set(sizeX, data.maxY, sizeX);
      geometry.boundingBox = new Box3(_min.clone(), _max.clone());
      geometry.boundingSphere = geometry.boundingBox.getBoundingSphere(new Sphere());

      const k = key(data.cx, data.cz);
      const entry = entries.get(k);
      const triangles = data.indices.length / 3;
      if (entry) {
        entry.mesh.geometry.dispose();
        entry.mesh.geometry = geometry;
        entry.mesh.material = materialFor(data.lod);
        entry.mesh.userData.lod = data.lod;
        entry.triangles = triangles;
        return;
      }
      const mesh = new Mesh(geometry, materialFor(data.lod));
      mesh.name = `terrain ${data.cx},${data.cz}`;
      mesh.position.set(data.originX, 0, data.originZ);
      mesh.matrixAutoUpdate = false;
      mesh.updateMatrix();
      mesh.receiveShadow = true;
      // Read by the terrain material's LOD tint (debug).
      mesh.userData.lod = data.lod;
      group.add(mesh);
      entries.set(k, { mesh, triangles });
    },
    remove(cx, cz) {
      const k = key(cx, cz);
      const entry = entries.get(k);
      if (!entry) return;
      group.remove(entry.mesh);
      entry.mesh.geometry.dispose();
      // three keeps a mesh's render objects (every pass it drew in) until the mesh itself is
      // disposed; a geometry's dispose doesn't free them (P18.6: a leak per unloaded chunk).
      entry.mesh.dispose();
      entries.delete(k);
    },
    refreshMaterials() {
      for (const { mesh } of entries.values()) {
        const lod: unknown = mesh.userData.lod;
        mesh.material = materialFor(typeof lod === 'number' ? lod : 0);
      }
    },
    get count() {
      return entries.size;
    },
    triangles() {
      let total = 0;
      for (const entry of entries.values()) total += entry.triangles;
      return total;
    },
    dispose() {
      for (const entry of entries.values()) {
        group.remove(entry.mesh);
        entry.mesh.geometry.dispose();
        entry.mesh.dispose();
      }
      entries.clear();
    },
  };
}
