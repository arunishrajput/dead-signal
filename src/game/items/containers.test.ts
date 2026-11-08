import type { PrefabContainer } from '@game/buildings/prefab-expand';
import { createGameEvents } from '@game/events';
import { createInteractableRegistry } from '@game/interaction/registry';
import { createInventoryStore } from '@game/stores/inventory.store';
import { describe, expect, it } from 'vitest';
import { registerContainers } from './containers';
import { createInventoryService } from './inventory-service';

const TRUNK: PrefabContainer = {
  id: 'poi:test/container:trunk',
  kind: 'container',
  position: [0, 0.4, 0],
  yawDeg: 0,
  items: [
    { item: 'item:payal', count: 1 },
    { item: 'item:cell', count: 2 },
  ],
  key: 'item:key-dhaba-back-room',
};

function setup(emptied: string[] = []) {
  const registry = createInteractableRegistry(8);
  const events = createGameEvents();
  const inventory = createInventoryService({ store: createInventoryStore(), events });
  const heard: string[] = [];
  events.on('container:locked', (e) => heard.push(`locked ${e.id}`));
  events.on('container:emptied', (e) => heard.push(`emptied ${e.id}`));
  let t = 0;
  const remove = registerContainers(registry, inventory, events, [TRUNK], emptied, () => t);
  const tick = (ms: number) => {
    t += ms;
  };
  const eye = { x: 0, y: 1.6, z: 1 };
  return { registry, inventory, heard, remove, tick, eye };
}

describe('containers (P11.10)', () => {
  it('a locked one says Locked after a try, then Open again; nothing comes out', () => {
    const s = setup();
    const trunk = s.registry.get(TRUNK.id);
    if (!trunk) throw new Error('not registered');
    expect(trunk.verb()).toBe('open');
    trunk.interact(s.eye);
    expect(trunk.verb()).toBe('locked');
    expect(s.heard).toEqual([`locked ${TRUNK.id}`]);
    expect(s.inventory.count('item:payal')).toBe(0);
    s.tick(2000);
    expect(trunk.verb()).toBe('open');
  });

  it('with its key: Unlock, everything out, emptied and gone from the registry', () => {
    const s = setup();
    s.inventory.add('item:key-dhaba-back-room');
    const trunk = s.registry.get(TRUNK.id);
    expect(trunk?.verb()).toBe('unlock');
    trunk?.interact(s.eye);
    expect(s.inventory.count('item:payal')).toBe(1);
    expect(s.inventory.count('item:cell')).toBe(2);
    expect(s.heard).toEqual([`emptied ${TRUNK.id}`]);
    expect(s.registry.get(TRUNK.id)).toBeUndefined();
  });

  it('keeps what does not fit', () => {
    const s = setup();
    s.inventory.add('item:key-dhaba-back-room');
    // Fill all eight slots.
    s.inventory.add('item:nail', 3);
    for (let i = 0; i < 7; i++) s.inventory.add('item:matches');
    const trunk = s.registry.get(TRUNK.id);
    trunk?.interact(s.eye);
    expect(s.inventory.count('item:payal')).toBe(1);
    expect(s.inventory.count('item:cell')).toBe(0);
    expect(s.registry.get(TRUNK.id)?.available()).toBe(true);
    expect(s.heard).toEqual([]);
  });

  it('skips containers already emptied (world deltas)', () => {
    const s = setup([TRUNK.id]);
    expect(s.registry.get(TRUNK.id)).toBeUndefined();
  });
});
