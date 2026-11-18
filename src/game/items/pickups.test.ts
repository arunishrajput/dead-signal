import type { PrefabItem } from '@game/buildings/prefab-expand';
import { createGameEvents } from '@game/events';
import { createInteractableRegistry } from '@game/interaction/registry';
import { createInventoryStore } from '@game/stores/inventory.store';
import { Group } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createInventoryService } from './inventory-service';
import type { ItemModelAssets } from './item-models';
import { createPickups } from './pickups';

const paper = (id: string, x: number, z: number): PrefabItem => ({
  id: `poi:test/item:${id}`,
  kind: 'doc:vikram-log',
  position: [x, 0.8, z],
  yawDeg: 0,
  count: 1,
});

describe('pickups', () => {
  it('draws only the pickups within the draw distance, in world space (P16.8)', () => {
    const events = createGameEvents();
    const pickups = createPickups({
      registry: createInteractableRegistry(8),
      inventory: createInventoryService({ store: createInventoryStore(), events }),
      // Papers are procedural: nothing loads.
      assets: {} as ItemModelAssets,
      events,
    });
    // A POI's group 100 m east, turned half round: local (−10, 0) lies at world (110, 0).
    const poi = new Group();
    poi.position.set(100, 0, 0);
    poi.rotation.y = Math.PI;
    const near = paper('near', -10, 0);
    const far = paper('far', 30, 0);
    pickups.addPoi([near, far], () => poi);
    const shown = () =>
      Object.fromEntries(
        poi.children.map((g) => [g.name.slice('poi:test/item:'.length), g.visible]),
      );

    pickups.cull(100, 0, 30);
    expect(shown()).toEqual({ near: true, far: true });
    pickups.cull(130, 0, 30);
    expect(shown()).toEqual({ near: true, far: false });
    pickups.cull(0, 0, 30);
    expect(shown()).toEqual({ near: false, far: false });
    pickups.dispose();
  });
});
