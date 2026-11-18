import type { ItemDef, ProceduralItemModel } from '@content/schemas/item.schema';
import type { LoadedModel } from '@engine/assets';
import { instantiateModel } from '@engine/assets';
import type { AssetId } from '@generated/assets';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { attribute, vec4 } from 'three/tsl';
import type { BufferGeometry } from 'three/webgpu';
import {
  BoxGeometry,
  BufferAttribute,
  Color,
  CylinderGeometry,
  Euler,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardNodeMaterial,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  Vector3,
} from 'three/webgpu';

/**
 * An item drawn on its own (P11.2): the jhola's renders, examine, a pickup in the world, a placed
 * diya. Real size in metres, resting on y = 0, centred on x/z. Owns its geometry (a coded model
 * shares the coded models' one material; a GLB is held): dispose it.
 */
export type ItemModel = {
  readonly object: Group;
  dispose(): void;
};

export type ItemModelAssets = {
  acquireModel(id: AssetId): Promise<LoadedModel>;
  release(id: AssetId): void;
};

type Finish = { readonly color: string; readonly metalness?: number; readonly roughness?: number };

const _m = new Matrix4();
const _q = new Quaternion();
const _e = new Euler();
const _c = new Color();
const _one = new Vector3(1, 1, 1);

/**
 * The coded models' one material, shared and freed with its last model (P16.8: a fresh material
 * per model compiled a program of its own, a hitch on WebGL wherever new pickups came into view;
 * the bazaar's four, 1 s at its tea stall).
 */
let shared: { material: MeshStandardNodeMaterial; users: number } | null = null;

function acquireMaterial(): MeshStandardNodeMaterial {
  if (!shared) {
    const material = new MeshStandardNodeMaterial();
    material.name = 'item';
    material.colorNode = vec4(attribute('color', 'vec3'), 1);
    const pbr = attribute('pbr', 'vec2');
    material.metalnessNode = pbr.x;
    material.roughnessNode = pbr.y;
    shared = { material, users: 0 };
  }
  shared.users += 1;
  return shared.material;
}

function releaseMaterial(): void {
  if (!shared) return;
  shared.users -= 1;
  if (shared.users > 0) return;
  shared.material.dispose();
  shared = null;
}

/**
 * A coded model's parts, merged into one geometry with per-vertex colour and (metalness,
 * roughness) under one node material: one draw call per item (the draw budget is tight indoors,
 * PROGRESS Known Issues). `add` takes a primitive, its finish (or one per vertex group of 4 for a
 * box's faces) and its pose.
 */
function parts() {
  const pieces: BufferGeometry[] = [];
  const add = (
    geometry: BufferGeometry,
    finish: Finish | readonly Finish[],
    at: readonly [number, number, number] = [0, 0, 0],
    rotation: readonly [number, number, number] = [0, 0, 0],
  ): void => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.clearGroups();
    for (const name of Object.keys(g.attributes)) {
      if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    }
    const n = g.getAttribute('position').count;
    const color = new Float32Array(n * 3);
    const pbr = new Float32Array(n * 2);
    // A box's faces: 6 vertices each once non-indexed, in the order +x, −x, +y, −y, +z, −z.
    const per = Array.isArray(finish) ? Math.max(1, Math.floor(n / finish.length)) : n;
    for (let i = 0; i < n; i++) {
      const f = (
        Array.isArray(finish) ? finish[Math.min(finish.length - 1, Math.floor(i / per))] : finish
      ) as Finish;
      _c.set(f.color);
      color[i * 3] = _c.r;
      color[i * 3 + 1] = _c.g;
      color[i * 3 + 2] = _c.b;
      pbr[i * 2] = f.metalness ?? 0;
      pbr[i * 2 + 1] = f.roughness ?? 0.8;
    }
    g.setAttribute('color', new BufferAttribute(color, 3));
    g.setAttribute('pbr', new BufferAttribute(pbr, 2));
    _q.setFromEuler(_e.set(rotation[0], rotation[1], rotation[2]));
    g.applyMatrix4(_m.compose(new Vector3(at[0], at[1], at[2]), _q, _one));
    pieces.push(g);
  };
  const done = (name: string): ItemModel => {
    const geometry = mergeGeometries(pieces);
    for (const g of pieces) g.dispose();
    if (!geometry) throw new Error(`[items] ${name}: nothing to merge`);
    const material = acquireMaterial();
    const mesh = new Mesh(geometry, material);
    mesh.name = `item:${name}`;
    // Small things: their shadows would cost a draw per cascade and show as specks.
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    const group = new Group();
    group.name = `item:${name}`;
    group.add(mesh);
    let live = true;
    return {
      object: group,
      dispose() {
        if (!live) return;
        live = false;
        group.removeFromParent();
        geometry.dispose();
        releaseMaterial();
      },
    };
  };
  return { add, done };
}

/** A lathe profile from (radius, height) pairs in metres. */
const lathe = (profile: readonly (readonly [number, number])[], segments = 24): LatheGeometry =>
  new LatheGeometry(
    profile.map(([r, y]) => new Vector2(r, y)),
    segments,
  );

const BUILDERS: Readonly<Record<ProceduralItemModel, () => ItemModel>> = {
  // A 1997 steel two-cell torch, lying along x: a ribbed barrel and a flared head.
  torch() {
    const p = parts();
    const steel: Finish = { color: '#8f8d86', metalness: 0.85, roughness: 0.38 };
    const lens: Finish = { color: '#d9d6c8', metalness: 0.2, roughness: 0.08 };
    const body = lathe([
      [0, 0],
      [0.017, 0],
      [0.019, 0.004],
      [0.019, 0.16],
      [0.021, 0.165],
      [0.031, 0.205],
      [0.032, 0.228],
      [0.029, 0.23],
    ]);
    p.add(body, steel, [-0.115, 0.032, 0], [0, 0, -Math.PI / 2]);
    p.add(
      new CylinderGeometry(0.029, 0.029, 0.002, 24),
      lens,
      [0.116, 0.032, 0],
      [0, 0, Math.PI / 2],
    );
    // The slide switch.
    p.add(new BoxGeometry(0.018, 0.006, 0.008), steel, [-0.02, 0.052, 0]);
    return p.done('torch');
  },
  // A D-size cell (34 × 61 mm) in a red wrapper, silver ends and a nub.
  cell() {
    const p = parts();
    const wrapper: Finish = { color: '#8e1f18', roughness: 0.45 };
    const metal: Finish = { color: '#b9b8b2', metalness: 0.9, roughness: 0.3 };
    p.add(new CylinderGeometry(0.017, 0.017, 0.056, 24, 1, true), wrapper, [0, 0.0305, 0]);
    p.add(new CylinderGeometry(0.0168, 0.0168, 0.0025, 24), metal, [0, 0.00125, 0]);
    p.add(new CylinderGeometry(0.0168, 0.0168, 0.0025, 24), metal, [0, 0.05975, 0]);
    p.add(new CylinderGeometry(0.005, 0.005, 0.002, 16), metal, [0, 0.062, 0]);
    return p.done('cell');
  },
  // A matchbox: yellow label top and bottom, brown strikers on the long sides.
  matchbox() {
    const p = parts();
    const label: Finish = { color: '#c99a26', roughness: 0.9 };
    const striker: Finish = { color: '#4a2f1d', roughness: 1 };
    const card: Finish = { color: '#a88a5c', roughness: 0.95 };
    // One finish per face: +x, −x, +y, −y, +z, −z.
    p.add(
      new BoxGeometry(0.054, 0.016, 0.036),
      [card, card, label, label, striker, striker],
      [0, 0.008, 0],
    );
    return p.done('matchbox');
  },
  // A small bottle of mustard oil with a red cap.
  'oil-bottle'() {
    const p = parts();
    const glass: Finish = { color: '#b07c1c', metalness: 0, roughness: 0.12 };
    const cap: Finish = { color: '#7d1b16', roughness: 0.5 };
    p.add(
      lathe([
        [0, 0],
        [0.026, 0],
        [0.029, 0.006],
        [0.029, 0.085],
        [0.024, 0.1],
        [0.011, 0.112],
        [0.01, 0.125],
      ]),
      glass,
    );
    p.add(new CylinderGeometry(0.012, 0.012, 0.014, 16), cap, [0, 0.131, 0]);
    return p.done('oil-bottle');
  },
  // Coarse salt in a knotted cloth pouch.
  'salt-pouch'() {
    const p = parts();
    const cloth: Finish = { color: '#d6cfbf', roughness: 1 };
    const cord: Finish = { color: '#6b4a2b', roughness: 0.9 };
    const bag = new SphereGeometry(0.045, 20, 14);
    // Sag: wider at the bottom, gathered at the neck.
    const pos = bag.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      const t = (y + 0.045) / 0.09;
      const squeeze = 1.1 - 0.75 * t * t;
      pos.setXYZ(i, pos.getX(i) * squeeze, y * 0.8, pos.getZ(i) * squeeze);
    }
    bag.computeVertexNormals();
    p.add(bag, cloth, [0, 0.036, 0]);
    p.add(new TorusGeometry(0.012, 0.0025, 8, 20), cord, [0, 0.07, 0], [Math.PI / 2, 0, 0]);
    p.add(new CylinderGeometry(0.004, 0.011, 0.016, 12), cloth, [0, 0.08, 0]);
    return p.done('salt-pouch');
  },
  // A card of fuse wire (P16.3): a printed cardboard card with copper wire wound round it.
  'fuse-wire'() {
    const p = parts();
    const card: Finish = { color: '#c9b37a', roughness: 0.95 };
    const copper: Finish = { color: '#b8693a', metalness: 0.9, roughness: 0.35 };
    p.add(new BoxGeometry(0.07, 0.003, 0.045), card, [0, 0.0015, 0]);
    for (let i = 0; i < 7; i++) {
      const z = -0.015 + i * 0.005;
      p.add(new BoxGeometry(0.052, 0.0012, 0.0012), copper, [0, 0.0036, z]);
      p.add(new BoxGeometry(0.052, 0.0012, 0.0012), copper, [0, -0.0004, z]);
    }
    return p.done('fuse-wire');
  },
  // A steel jerrycan of diesel (P17.4), standing: olive paint, its three handles and the spout cap.
  jerrycan() {
    const p = parts();
    const paint: Finish = { color: '#4d5233', metalness: 0.4, roughness: 0.6 };
    const steel: Finish = { color: '#6d6a63', metalness: 0.8, roughness: 0.45 };
    p.add(new BoxGeometry(0.34, 0.46, 0.16), paint, [0, 0.23, 0]);
    // The pressed cross on each face.
    p.add(new BoxGeometry(0.3, 0.015, 0.165), paint, [0, 0.23, 0], [0, 0, 0.5]);
    p.add(new BoxGeometry(0.3, 0.015, 0.165), paint, [0, 0.23, 0], [0, 0, -0.5]);
    for (const x of [-0.07, 0, 0.07])
      p.add(new BoxGeometry(0.025, 0.05, 0.03), steel, [x, 0.48, 0]);
    p.add(new BoxGeometry(0.17, 0.016, 0.03), steel, [0, 0.505, 0]);
    p.add(new CylinderGeometry(0.022, 0.022, 0.04, 14), steel, [0.12, 0.47, 0]);
    return p.done('jerrycan');
  },
  // A generator's starting handle (P17.4): a cranked iron bar with a wooden grip, lying flat.
  crank() {
    const p = parts();
    const iron: Finish = { color: '#2f2b28', metalness: 0.7, roughness: 0.55 };
    const wood: Finish = { color: '#6b4426', roughness: 0.85 };
    p.add(new CylinderGeometry(0.009, 0.009, 0.3, 10), iron, [0, 0.012, 0], [0, 0, Math.PI / 2]);
    p.add(
      new CylinderGeometry(0.009, 0.009, 0.16, 10),
      iron,
      [0.15, 0.012, 0.08],
      [Math.PI / 2, 0, 0],
    );
    p.add(
      new CylinderGeometry(0.009, 0.009, 0.12, 10),
      iron,
      [0.21, 0.012, 0.16],
      [0, 0, Math.PI / 2],
    );
    p.add(
      new CylinderGeometry(0.016, 0.016, 0.1, 12),
      wood,
      [0.29, 0.016, 0.16],
      [0, 0, Math.PI / 2],
    );
    // The dog end that takes the engine's shaft.
    p.add(new BoxGeometry(0.03, 0.022, 0.022), iron, [-0.155, 0.012, 0]);
    return p.done('crank');
  },
  // A mashaal (P17.2): a bamboo staff with rag bound round its head, oil-black, lying along x.
  mashaal() {
    const p = parts();
    const bamboo: Finish = { color: '#8a7444', roughness: 0.8 };
    const rag: Finish = { color: '#2b2219', roughness: 1 };
    p.add(new CylinderGeometry(0.014, 0.016, 0.7, 10), bamboo, [0, 0.019, 0], [0, 0, Math.PI / 2]);
    for (const x of [-0.12, 0.08]) {
      p.add(new TorusGeometry(0.016, 0.003, 6, 14), bamboo, [x, 0.019, 0], [0, Math.PI / 2, 0]);
    }
    p.add(new CylinderGeometry(0.036, 0.03, 0.14, 12), rag, [0.33, 0.036, 0], [0, 0, Math.PI / 2]);
    return p.done('mashaal');
  },
  // A long iron nail, rusted, lying along x.
  nail() {
    const p = parts();
    const iron: Finish = { color: '#3a2a20', metalness: 0.55, roughness: 0.85 };
    p.add(new CylinderGeometry(0.0035, 0.0035, 0.11, 10), iron, [0, 0.008, 0], [0, 0, Math.PI / 2]);
    p.add(
      new CylinderGeometry(0.008, 0.008, 0.0025, 14),
      iron,
      [-0.056, 0.008, 0],
      [0, 0, Math.PI / 2],
    );
    p.add(
      new CylinderGeometry(0.0035, 0.0001, 0.014, 10),
      iron,
      [0.062, 0.008, 0],
      [0, 0, -Math.PI / 2],
    );
    return p.done('nail');
  },
  // A small brass key on a loop of string, lying flat.
  key() {
    const p = parts();
    const brass: Finish = { color: '#b08a3e', metalness: 0.9, roughness: 0.35 };
    const string: Finish = { color: '#c8b48c', roughness: 1 };
    p.add(new TorusGeometry(0.011, 0.003, 10, 24), brass, [-0.03, 0.003, 0], [Math.PI / 2, 0, 0]);
    p.add(
      new CylinderGeometry(0.0026, 0.0026, 0.042, 10),
      brass,
      [0.0, 0.003, 0],
      [0, 0, Math.PI / 2],
    );
    p.add(new BoxGeometry(0.008, 0.0035, 0.01), brass, [0.016, 0.003, 0.006]);
    p.add(new BoxGeometry(0.004, 0.0035, 0.006), brass, [0.008, 0.003, 0.005]);
    p.add(
      new TorusGeometry(0.024, 0.0011, 6, 28),
      string,
      [-0.058, 0.0012, 0],
      [Math.PI / 2, 0, 0],
    );
    return p.done('key');
  },
  // A folded sheet lying flat (a letter, a circular, a cutting): two leaves, one lifted a little.
  paper() {
    const p = parts();
    const sheet: Finish = { color: '#d9cfb6', roughness: 1 };
    const inside: Finish = { color: '#cfc4a8', roughness: 1 };
    p.add(new BoxGeometry(0.15, 0.0012, 0.21), sheet, [0, 0.0006, 0]);
    p.add(new BoxGeometry(0.15, 0.0012, 0.105), inside, [0, 0.0045, 0.05], [0.07, 0, 0]);
    return p.done('paper');
  },
  // A child's silver anklet, lying flat; five little bells left on it.
  payal() {
    const p = parts();
    const silver: Finish = { color: '#cfcdc5', metalness: 1, roughness: 0.28 };
    const r = 0.034;
    p.add(new TorusGeometry(r, 0.0019, 8, 48), silver, [0, 0.0019, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 1.3 + 0.4;
      p.add(new SphereGeometry(0.0034, 10, 8), silver, [
        Math.cos(a) * (r + 0.004),
        0.0034,
        Math.sin(a) * (r + 0.004),
      ]);
    }
    return p.done('payal');
  },
};

/** A coded item model (synchronous; unit-tested). */
export function buildProceduralItem(kind: ProceduralItemModel): ItemModel {
  return BUILDERS[kind]();
}

/** An item's model: coded, or a copy of its prop's GLB (held until disposed). */
export async function createItemModel(def: ItemDef, assets: ItemModelAssets): Promise<ItemModel> {
  const model = def.model;
  if ('procedural' in model) return buildProceduralItem(model.procedural);
  const id = model.asset as AssetId;
  const loaded = await assets.acquireModel(id);
  const group = new Group();
  group.name = def.id;
  const copy = instantiateModel(loaded);
  copy.scale.setScalar(model.scale);
  group.add(copy);
  let held = true;
  return {
    object: group,
    dispose() {
      group.removeFromParent();
      if (held) assets.release(id);
      held = false;
    },
  };
}
