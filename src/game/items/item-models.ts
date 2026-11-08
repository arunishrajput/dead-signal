import type { ItemDef, ProceduralItemModel } from '@content/schemas/item.schema';
import type { LoadedModel } from '@engine/assets';
import { instantiateModel } from '@engine/assets';
import type { AssetId } from '@generated/assets';
import type { BufferGeometry, Material } from 'three/webgpu';
import {
  BoxGeometry,
  Color,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshStandardNodeMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
} from 'three/webgpu';

/**
 * An item drawn on its own (P11.2): the jhola's renders, examine, a pickup in the world, a placed
 * diya. Real size in metres, resting on y = 0, centred on x/z. Owns its geometry and materials
 * (or holds its GLB): dispose it.
 */
export type ItemModel = {
  readonly object: Group;
  dispose(): void;
};

export type ItemModelAssets = {
  acquireModel(id: AssetId): Promise<LoadedModel>;
  release(id: AssetId): void;
};

type Finish = { color: string; metalness?: number; roughness?: number };

/** A model's parts: the geometries and materials it made, disposed together. */
function parts() {
  const geometries: BufferGeometry[] = [];
  const materials: Material[] = [];
  const group = new Group();
  const material = (f: Finish): MeshStandardNodeMaterial => {
    const m = new MeshStandardNodeMaterial();
    m.color = new Color(f.color);
    m.metalness = f.metalness ?? 0;
    m.roughness = f.roughness ?? 0.8;
    materials.push(m);
    return m;
  };
  const add = (
    geometry: BufferGeometry,
    m: Material | Material[],
    at: readonly [number, number, number] = [0, 0, 0],
    rotation: readonly [number, number, number] = [0, 0, 0],
  ): Mesh => {
    geometries.push(geometry);
    const mesh = new Mesh(geometry, m);
    mesh.position.set(at[0], at[1], at[2]);
    mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return mesh;
  };
  const done = (name: string): ItemModel => {
    group.name = `item:${name}`;
    return {
      object: group,
      dispose() {
        group.removeFromParent();
        for (const g of geometries) g.dispose();
        for (const m of materials) m.dispose();
      },
    };
  };
  return { material, add, done };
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
    const steel = p.material({ color: '#8f8d86', metalness: 0.85, roughness: 0.38 });
    const lens = p.material({ color: '#d9d6c8', metalness: 0.2, roughness: 0.08 });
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
    const wrapper = p.material({ color: '#8e1f18', roughness: 0.45 });
    const metal = p.material({ color: '#b9b8b2', metalness: 0.9, roughness: 0.3 });
    p.add(new CylinderGeometry(0.017, 0.017, 0.056, 24, 1, true), wrapper, [0, 0.0305, 0]);
    p.add(new CylinderGeometry(0.0168, 0.0168, 0.0025, 24), metal, [0, 0.00125, 0]);
    p.add(new CylinderGeometry(0.0168, 0.0168, 0.0025, 24), metal, [0, 0.05975, 0]);
    p.add(new CylinderGeometry(0.005, 0.005, 0.002, 16), metal, [0, 0.062, 0]);
    return p.done('cell');
  },
  // A matchbox: yellow label top and bottom, brown strikers on the long sides.
  matchbox() {
    const p = parts();
    const label = p.material({ color: '#c99a26', roughness: 0.9 });
    const striker = p.material({ color: '#4a2f1d', roughness: 1 });
    const card = p.material({ color: '#a88a5c', roughness: 0.95 });
    // BoxGeometry's groups: +x, −x, +y, −y, +z, −z.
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
    const glass = p.material({ color: '#b07c1c', metalness: 0, roughness: 0.12 });
    const cap = p.material({ color: '#7d1b16', roughness: 0.5 });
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
    const cloth = p.material({ color: '#d6cfbf', roughness: 1 });
    const cord = p.material({ color: '#6b4a2b', roughness: 0.9 });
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
  // A long iron nail, rusted, lying along x.
  nail() {
    const p = parts();
    const iron = p.material({ color: '#3a2a20', metalness: 0.55, roughness: 0.85 });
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
    const brass = p.material({ color: '#b08a3e', metalness: 0.9, roughness: 0.35 });
    const string = p.material({ color: '#c8b48c', roughness: 1 });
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
  // A child's silver anklet, lying flat; five little bells left on it.
  payal() {
    const p = parts();
    const silver = p.material({ color: '#cfcdc5', metalness: 1, roughness: 0.28 });
    const r = 0.034;
    p.add(new TorusGeometry(r, 0.0019, 8, 48), silver, [0, 0.0019, 0], [Math.PI / 2, 0, 0]);
    const bell = new SphereGeometry(0.0034, 10, 8);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 1.3 + 0.4;
      p.add(i === 0 ? bell : bell.clone(), silver, [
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
