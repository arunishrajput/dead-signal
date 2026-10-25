import type { RoadKind } from '@content/schemas/world.schema';
import type { RoadTuning } from '@content/tuning/roads';
import type { GeometryData, RibbonPiece } from '@engine/procgen';
import { chamferBox, extrude, toBufferGeometry, transformGeometry } from '@engine/procgen';
import { grime, rgb } from '@engine/render/tsl/weathering';
import { float, mix, positionGeometry, step, vec4 } from 'three/tsl';
import type { Material } from 'three/webgpu';
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import type { RoadPlan } from './roads';

/**
 * The road network's meshes (P5.1): one ribbon mesh per kind per chunk, made the first time its
 * chunk shows and kept (hidden) after it unloads, so a chunk crossing back is free. Milestones
 * and kerbs are one instanced mesh each for the whole valley (a few hundred small blocks).
 */
export type RoadMeshes = {
  readonly group: Group;
  show(cx: number, cz: number): void;
  hide(cx: number, cz: number): void;
  /** Ribbon meshes shown now, and made so far. */
  readonly shown: number;
  readonly made: number;
  /** One zero-area mesh per kind's material, for `createPrecompileGroup`. */
  precompileMeshes(): Mesh[];
  dispose(): void;
};

/** Roads draw before the terrain (render order 0). */
const ROAD_RENDER_ORDER = -1;

type Slot = { readonly kind: RoadKind; readonly piece: RibbonPiece; mesh: Mesh | null };

function ribbonGeometry(piece: RibbonPiece): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(piece.positions, 3));
  geometry.setAttribute('normal', new BufferAttribute(piece.normals, 3));
  geometry.setAttribute('uv', new BufferAttribute(piece.uvs, 2));
  geometry.setAttribute('edge', new BufferAttribute(piece.edges, 1));
  geometry.setIndex(new BufferAttribute(piece.indices, 1));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createRoadMeshes(
  plan: RoadPlan,
  materialFor: (kind: RoadKind) => Material,
  chunksPerSide: number,
): RoadMeshes {
  const group = new Group();
  group.name = 'roads';
  const slots = new Map<number, Slot[]>();
  for (const { kind, pieces } of plan.ribbons) {
    for (const piece of pieces) {
      const key = piece.cz * chunksPerSide + piece.cx;
      const list = slots.get(key) ?? [];
      list.push({ kind, piece, mesh: null });
      slots.set(key, list);
    }
  }
  let shown = 0;
  let made = 0;
  const visible = new Set<number>();

  return {
    group,
    show(cx, cz) {
      const key = cz * chunksPerSide + cx;
      if (visible.has(key)) return;
      visible.add(key);
      for (const slot of slots.get(key) ?? []) {
        if (!slot.mesh) {
          const mesh = new Mesh(ribbonGeometry(slot.piece), materialFor(slot.kind));
          mesh.name = `road ${slot.kind} ${cx},${cz}`;
          mesh.matrixAutoUpdate = false;
          mesh.receiveShadow = true;
          // Before the terrain: the ground under the road then fails the depth test early
          // instead of running the splat shader for pixels the road covers.
          mesh.renderOrder = ROAD_RENDER_ORDER;
          slot.mesh = mesh;
          made++;
        }
        group.add(slot.mesh);
        shown++;
      }
    },
    hide(cx, cz) {
      const key = cz * chunksPerSide + cx;
      if (!visible.delete(key)) return;
      for (const slot of slots.get(key) ?? []) {
        if (!slot.mesh) continue;
        group.remove(slot.mesh);
        shown--;
      }
    },
    get shown() {
      return shown;
    },
    get made() {
      return made;
    },
    precompileMeshes() {
      return plan.ribbons.map(({ kind }) => {
        const geometry = new BufferGeometry();
        for (const [name, size] of [
          ['position', 3],
          ['normal', 3],
          ['uv', 2],
          ['edge', 1],
        ] as const) {
          geometry.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
        }
        // Indexed like the pieces (32-bit): three keys pipelines by the index too.
        geometry.setIndex(new BufferAttribute(new Uint32Array([0, 1, 2]), 1));
        const mesh = new Mesh(geometry, materialFor(kind));
        mesh.receiveShadow = true;
        return mesh;
      });
    },
    dispose() {
      for (const list of slots.values()) {
        for (const slot of list) {
          if (!slot.mesh) continue;
          group.remove(slot.mesh);
          slot.mesh.geometry.dispose();
          slot.mesh = null;
        }
      }
      visible.clear();
      shown = 0;
    },
  };
}

/** A stone with a rounded top, standing on y = 0 with its broad faces towards ±z. */
function roundedStone(widthM: number, depthM: number, heightM: number): GeometryData {
  const r = widthM / 2;
  const shoulder = heightM - r;
  const profile: [number, number][] = [
    [-r, 0],
    [r, 0],
  ];
  const arc = 10;
  for (let k = 0; k <= arc; k++) {
    const a = (Math.PI * k) / arc;
    profile.push([r * Math.cos(a), shoulder + r * Math.sin(a)]);
  }
  // Profile in x–z, extruded along y by the depth, then stood up: (x, y, z) → (x, z, −y).
  const lying = extrude(profile, { heightM: depthM, uvScaleM: 1 });
  const stand = new Matrix4()
    .makeRotationX(-Math.PI / 2)
    .premultiply(new Matrix4().makeTranslation(0, 0, depthM / 2));
  return transformGeometry(lying, stand);
}

/**
 * Painted stone: `capColor` above `capFromY` (in the geometry's own space: these are instanced),
 * grimy towards the ground. Instance colours multiply in (the kerbs' paint).
 */
function stoneMaterial(bodyColor: string, capColor: string, capFromY: number): Material {
  const material = new MeshStandardNodeMaterial();
  material.name = 'road furniture';
  const painted = {
    color: mix(rgb(bodyColor), rgb(capColor), step(capFromY, positionGeometry.y)),
    roughness: float(0.85),
    metalness: float(0),
  };
  const dirty = grime(painted, {
    amount: 0.75,
    color: '#4a3d30',
    scaleM: 0.6,
    groundM: 0.3,
    local: positionGeometry,
  });
  material.colorNode = vec4(dirty.color, 1);
  material.roughnessNode = dirty.roughness;
  material.metalnessNode = dirty.metalness;
  return material;
}

const _m = new Matrix4();
const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3(1, 1, 1);
const _up = new Vector3(0, 1, 0);
/** Furniture sinks this far into the verge, so uneven ground never shows a gap. */
const SINK_M = 0.04;

export type RoadFurniture = {
  readonly group: Group;
  readonly counts: { readonly milestones: number; readonly kerbs: number };
  dispose(): void;
};

/** Milestones (kilometre and small stones) and painted kerb blocks, instanced. */
export function createRoadFurniture(plan: RoadPlan, tuning: RoadTuning): RoadFurniture {
  const group = new Group();
  group.name = 'road furniture';
  const m = tuning.milestones;
  const disposables: { dispose(): void }[] = [];
  const instanced = (
    geometry: BufferGeometry,
    material: Material,
    items: readonly { x: number; y: number; z: number; yaw: number }[],
  ): InstancedMesh | null => {
    disposables.push(geometry, material);
    if (items.length === 0) return null;
    const mesh = new InstancedMesh(geometry, material, items.length);
    items.forEach((item, i) => {
      _q.setFromAxisAngle(_up, item.yaw);
      _p.set(item.x, item.y - SINK_M, item.z);
      mesh.setMatrixAt(i, _m.compose(_p, _q, _s));
    });
    mesh.computeBoundingSphere();
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };

  const km = plan.milestones.filter((s) => s.km);
  const small = plan.milestones.filter((s) => !s.km);
  instanced(
    toBufferGeometry(roundedStone(m.km.widthM, m.km.depthM, m.km.heightM)),
    stoneMaterial(m.bodyColor, m.capColor, m.km.heightM - m.capM),
    km,
  );
  instanced(
    toBufferGeometry(roundedStone(m.small.widthM, m.small.depthM, m.small.heightM)),
    stoneMaterial(m.bodyColor, m.smallCapColor, m.small.heightM),
    small,
  );

  const k = tuning.kerbs;
  const kerbMaterial = stoneMaterial('#ffffff', '#ffffff', k.blockM.height + 1);
  const kerbs = instanced(
    toBufferGeometry(
      chamferBox({
        size: [k.blockM.width, k.blockM.height, k.blockM.length],
        center: [0, k.blockM.height / 2, 0],
        bevelM: 0.025,
      }),
    ),
    kerbMaterial,
    plan.kerbs,
  );
  if (kerbs) {
    const paint = k.colors.map((hex) => new Color(hex));
    plan.kerbs.forEach((kerb, i) => {
      const color = paint[kerb.paint];
      if (color) kerbs.setColorAt(i, color);
    });
  }

  return {
    group,
    counts: { milestones: plan.milestones.length, kerbs: plan.kerbs.length },
    dispose() {
      group.removeFromParent();
      for (const d of disposables) d.dispose();
    },
  };
}
