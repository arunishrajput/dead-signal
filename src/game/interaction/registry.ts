import type { InteractKind, VerbId } from '@content/schemas/interaction.schema';
import type { Object3D } from 'three/webgpu';

/** A point in the world (the registry reads it; its owner may move it and call `moved`). */
export type Point = { x: number; y: number; z: number };

/**
 * Anything the player can touch (ARCHITECTURE §14), keyed by its EntityId. The owner (the doors,
 * a POI's spots, pickups) registers it and keeps it current; the focus system reads it.
 */
export type Interactable = {
  /** EntityId: `poi:dhaba/door:back-room`, `poi:dhaba/interactable:phone`, `item:…`. */
  readonly id: string;
  readonly kind: InteractKind;
  /** Where a cone pick aims (world). Mutate it in place, then call the registry's `moved`. */
  readonly point: Point;
  /** The prompt's verb now (a door: open or close). */
  verb(): VerbId;
  /** Seconds `interact` must be held; 0 is a press. */
  holdS(): number;
  /** False hides it from focus (a far POI's door without its body, a used pickup). */
  available(): boolean;
  /** Its own mesh, if it has one, for the focus hint (a door's leaf, a pickup); null: none. */
  readonly hint: Object3D | null;
  /** Used by the player standing with the eye at `eye`. */
  interact(eye: Point): void;
};

/** The interactables in play, found by EntityId, by collider and by place. */
export type InteractableRegistry = {
  /** Adds it (its id must be new); returns the remover. */
  add(item: Interactable): () => void;
  get(id: string): Interactable | undefined;
  /** Its point moved: re-files it in the grid. */
  moved(id: string): void;
  /** A collider (a door's leaf) that stands for `id` when the centre ray hits it. */
  bindCollider(handle: number, id: string): void;
  byCollider(handle: number): Interactable | undefined;
  /**
   * Fills `out` with those filed within one grid cell of `p` (everything within `gridCellM`, and
   * some a little further), returns it. Allocation-free once `out` has grown.
   */
  near(p: Point, out: Interactable[]): Interactable[];
  readonly size: number;
  /**
   * Takes over focus (P11.9: placing a diya, a nail, salt): while set, it is the focus whenever
   * available (no ray, no cone), so its verb and hold ring show and `interact` uses it.
   */
  override: Interactable | null;
  /** Every id (debug). */
  ids(): string[];
  clear(): void;
};

const cellKey = (cx: number, cz: number): number => (cx + 32768) * 65536 + (cz + 32768);

/**
 * A plain uniform grid on x/z (ARCHITECTURE §14): an interaction query reads the 3 × 3 cells
 * around the eye. Cells are `cellM` wide (≥ the focus reach).
 */
export function createInteractableRegistry(cellM: number): InteractableRegistry {
  const byId = new Map<string, Interactable>();
  const cellOf = new Map<string, number>();
  const cells = new Map<number, Interactable[]>();
  const colliders = new Map<number, string>();

  const file = (item: Interactable): void => {
    const key = cellKey(Math.floor(item.point.x / cellM), Math.floor(item.point.z / cellM));
    cellOf.set(item.id, key);
    let list = cells.get(key);
    if (!list) {
      list = [];
      cells.set(key, list);
    }
    list.push(item);
  };
  const unfile = (id: string): void => {
    const key = cellOf.get(id);
    if (key === undefined) return;
    cellOf.delete(id);
    const list = cells.get(key);
    if (!list) return;
    const i = list.findIndex((x) => x.id === id);
    if (i !== -1) list.splice(i, 1);
    if (list.length === 0) cells.delete(key);
  };

  return {
    add(item) {
      if (byId.has(item.id)) throw new Error(`interactable ${item.id} is already registered`);
      byId.set(item.id, item);
      file(item);
      return () => {
        if (byId.get(item.id) !== item) return;
        byId.delete(item.id);
        unfile(item.id);
        for (const [handle, id] of colliders) if (id === item.id) colliders.delete(handle);
      };
    },
    get: (id) => byId.get(id),
    moved(id) {
      const item = byId.get(id);
      if (!item) return;
      unfile(id);
      file(item);
    },
    bindCollider(handle, id) {
      colliders.set(handle, id);
    },
    byCollider(handle) {
      const id = colliders.get(handle);
      return id === undefined ? undefined : byId.get(id);
    },
    near(p, out) {
      out.length = 0;
      const cx = Math.floor(p.x / cellM);
      const cz = Math.floor(p.z / cellM);
      for (let dx = -1; dx <= 1; dx++) {
        for (let dz = -1; dz <= 1; dz++) {
          const list = cells.get(cellKey(cx + dx, cz + dz));
          if (!list) continue;
          for (let i = 0; i < list.length; i++) out.push(list[i] as Interactable);
        }
      }
      return out;
    },
    get size() {
      return byId.size;
    },
    override: null,
    ids: () => [...byId.keys()],
    clear() {
      byId.clear();
      cellOf.clear();
      cells.clear();
      colliders.clear();
      this.override = null;
    },
  };
}
