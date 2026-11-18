import { ITEMS } from '@content/items/items';
import type { ItemId } from '@content/schemas/item.schema';
import { log } from '@engine/core/log';
import type { PrefabItem } from '@game/buildings/prefab-expand';
import type { GameEventBus } from '@game/events';
import type { InteractableRegistry } from '@game/interaction/registry';
import type { Material, Object3D } from 'three/webgpu';
import { Box3, Group, Mesh, Vector3 } from 'three/webgpu';
import type { InventoryService } from './inventory-service';
import type { ItemModel, ItemModelAssets } from './item-models';
import { buildProceduralItem, createItemModel } from './item-models';

const itemsLog = log.logger('items');
const DEG = Math.PI / 180;
/** A pickup's focus point rises this far over where it rests, at most (its model's middle). */
const MAX_POINT_RISE_M = 0.1;
const _box = new Box3();
const _size = new Vector3();
const _at = new Vector3();

type Pickup = {
  readonly spot: PrefabItem;
  readonly group: Group;
  /** Where it lies in the world (its POI never moves), for the draw distance. */
  readonly x: number;
  readonly z: number;
  model: ItemModel | null;
  left: number;
  unregister: (() => void) | null;
};

/**
 * Items lying in the world (P11.3): each a `pickup` interactable at its spot (its model the
 * focus hint) until picked up. Picking up adds what fits to the inventory (`item:picked`); what
 * doesn't stays (`inventory:full`). Picked ids are kept for P12's world deltas.
 */
export type Pickups = {
  /** A built POI's items: models placed under `parentFor(spot)` (loaded async), registered. */
  addPoi(items: readonly PrefabItem[], parentFor: (spot: PrefabItem) => Object3D): void;
  /**
   * Draws only the pickups within `drawM` of (x, z) (P16.8: a paper or a key further off is a
   * pixel or two, and each is a draw of its own, six more in a shadowed lamp's cube map).
   */
  cull(x: number, z: number, drawM: number): void;
  /** Pickups taken whole (EntityIds), in order. */
  picked(): readonly string[];
  /** Models still loading (the loading screen waits for 0: the warm-up must see them). */
  loading(): number;
  /**
   * One mesh per distinct material of the loaded models (sharing their geometry and material),
   * for a precompile group: the pickups hang in interiors, hidden while the warm-up runs.
   */
  warmMeshes(): Mesh[];
  /** Debug: every pickup still lying somewhere, with what's left. */
  list(): { id: string; item: string; left: number; loaded: boolean }[];
  dispose(): void;
};

export function createPickups(deps: {
  readonly registry: InteractableRegistry;
  readonly inventory: InventoryService;
  readonly assets: ItemModelAssets;
  /** Announces `pickup:taken` (the world deltas, P11.10). */
  readonly events?: GameEventBus;
  /** Pickups taken before (the world deltas): not placed again. */
  readonly taken?: () => readonly string[];
}): Pickups {
  const { registry, inventory, assets } = deps;
  const pickups = new Map<string, Pickup>();
  const taken: string[] = [];
  let live = true;
  let loading = 0;

  const remove = (p: Pickup): void => {
    p.unregister?.();
    p.unregister = null;
    p.model?.dispose();
    p.model = null;
    p.group.removeFromParent();
    pickups.delete(p.spot.id);
  };

  /** A paper (P11.6): a folded sheet; read, it's filed in the letters folder and announced. */
  const placePaper = (p: Pickup, documentId: string): void => {
    const [x, y, z] = p.spot.position;
    const point = { x, y: y + 0.01, z };
    const model = buildProceduralItem('paper');
    p.model = model;
    p.group.add(model.object);
    p.unregister = registry.add({
      id: p.spot.id,
      kind: 'read',
      point,
      verb: () => 'read',
      holdS: () => 0,
      available: () => true,
      hint: p.group,
      interact: () => {
        inventory.addLetter(documentId);
        taken.push(p.spot.id);
        remove(p);
        deps.events?.emit('pickup:taken', { entityId: p.spot.id });
        deps.events?.emit('document:found', { documentId, entityId: p.spot.id });
      },
    });
  };

  const place = (p: Pickup): void => {
    if (p.spot.kind.startsWith('doc:')) {
      placePaper(p, p.spot.kind);
      return;
    }
    const def = ITEMS.get(p.spot.kind as ItemId);
    if (!def) {
      itemsLog.warn(`${p.spot.id}: unknown item ${p.spot.kind}`);
      return;
    }
    const [x, y, z] = p.spot.position;
    const point = { x, y, z };
    p.unregister = registry.add({
      id: p.spot.id,
      kind: 'pickup',
      point,
      verb: () => 'pickUp',
      holdS: () => 0,
      available: () => p.model !== null,
      hint: p.group,
      interact: () => {
        const added = inventory.add(def.id, p.left, {
          ...(p.spot.charges === undefined ? {} : { charges: p.spot.charges }),
          from: { entityId: p.spot.id, pos: point },
        });
        p.left -= added;
        if (p.left > 0) return;
        taken.push(p.spot.id);
        remove(p);
        deps.events?.emit('pickup:taken', { entityId: p.spot.id });
      },
    });
    loading += 1;
    createItemModel(def, assets).then(
      (model) => {
        loading -= 1;
        if (!live || !pickups.has(p.spot.id)) {
          model.dispose();
          return;
        }
        p.model = model;
        p.group.add(model.object);
        // Aim at the model's middle, not its base.
        _box.setFromObject(model.object).getSize(_size);
        point.y = y + Math.min(MAX_POINT_RISE_M, _size.y / 2);
      },
      (error: unknown) => {
        loading -= 1;
        itemsLog.warn(`${p.spot.id}: its model failed to load`, error);
      },
    );
  };

  return {
    addPoi(items, parentFor) {
      for (const spot of items) {
        if (pickups.has(spot.id) || taken.includes(spot.id)) continue;
        if (deps.taken?.().includes(spot.id)) continue;
        const group = new Group();
        group.name = spot.id;
        group.position.set(spot.position[0], spot.position[1], spot.position[2]);
        group.rotation.y = spot.yawDeg * DEG;
        parentFor(spot).add(group);
        group.getWorldPosition(_at);
        const p: Pickup = {
          spot,
          group,
          x: _at.x,
          z: _at.z,
          model: null,
          left: spot.count,
          unregister: null,
        };
        pickups.set(spot.id, p);
        place(p);
      }
    },
    cull(x, z, drawM) {
      const max = drawM * drawM;
      for (const p of pickups.values()) {
        const dx = p.x - x;
        const dz = p.z - z;
        p.group.visible = dx * dx + dz * dz <= max;
      }
    },
    picked: () => taken,
    loading: () => loading,
    warmMeshes() {
      const seen = new Set<Material>();
      const out: Mesh[] = [];
      for (const p of pickups.values()) {
        p.model?.object.traverse((o) => {
          if (!(o instanceof Mesh) || Array.isArray(o.material) || seen.has(o.material)) return;
          seen.add(o.material);
          const mesh = new Mesh(o.geometry, o.material);
          mesh.castShadow = o.castShadow;
          mesh.receiveShadow = o.receiveShadow;
          out.push(mesh);
        });
      }
      return out;
    },
    list: () =>
      [...pickups.values()].map((p) => ({
        id: p.spot.id,
        item: p.spot.kind,
        left: p.left,
        loaded: p.model !== null,
      })),
    dispose() {
      live = false;
      for (const p of [...pickups.values()]) remove(p);
    },
  };
}
