import { createGameEvents } from '@game/events';
import { createInventoryStore } from '@game/stores/inventory.store';
import { describe, expect, it } from 'vitest';
import { countOf } from './inventory';
import { createInventoryService } from './inventory-service';

function setup() {
  const store = createInventoryStore();
  const events = createGameEvents();
  const heard: string[] = [];
  events.on('item:picked', (e) => heard.push(`picked ${e.itemId}×${e.count} ${e.entityId}`));
  events.on('inventory:full', (e) => heard.push(`full ${e.itemId}`));
  events.on('item:used', (e) => heard.push(`used ${e.itemId} ${e.use}`));
  events.on('item:combined', (e) =>
    heard.push(`combined ${e.a}+${e.b} → ${e.makes ?? e.loads ?? '?'}`),
  );
  return { store, events, heard, service: createInventoryService({ store, events }) };
}

const FROM = { entityId: 'poi:dhaba/item:cells', pos: { x: 1, y: 2, z: 3 } };

describe('inventory service', () => {
  it('starts with the torch and the radio in hand', () => {
    const { store } = setup();
    expect(store.getState().equipment).toEqual(['item:torch', 'item:radio']);
    expect(store.getState().slots).toHaveLength(8);
  });

  it('announces a pickup, and a full jhola for what does not fit', () => {
    const { service, heard } = setup();
    service.add('item:nail', 3);
    for (let i = 0; i < 6; i++) service.add('item:matches');
    expect(service.add('item:cell', 6, { from: FROM })).toBe(4);
    expect(heard).toEqual([`picked item:cell×4 ${FROM.entityId}`, 'full item:cell']);
  });

  it('uses a cell on the torch, then on the radio when the torch is gone', () => {
    const { service, heard } = setup();
    service.add('item:cell', 2);
    expect(service.use('item:cell')).toEqual({ ok: true, use: 'loadCell' });
    expect(service.count('item:cell')).toBe(1);
    service.remove('item:torch');
    expect(service.use('item:cell')).toEqual({ ok: true, use: 'loadCell' });
    expect(heard).toEqual([
      'combined item:cell+item:torch → torch',
      'combined item:cell+item:radio → radio',
    ]);
  });

  it('fills a diya with oil; refuses without one', () => {
    const { service, store } = setup();
    service.add('item:oil');
    expect(service.use('item:oil')).toEqual({ ok: false, reason: 'no-target' });
    service.add('item:diya');
    expect(service.use('item:oil')).toEqual({ ok: true, use: 'fillDiya' });
    expect(countOf(store.getState(), 'item:diya-filled')).toBe(1);
  });

  it('hands other behaviours to their systems as item:used', () => {
    const { service, heard } = setup();
    service.add('item:nail');
    expect(service.use('item:nail')).toEqual({ ok: true, use: 'driveNail' });
    // Using doesn't spend: the behaviour does, when it happens.
    expect(service.count('item:nail')).toBe(1);
    expect(service.use('item:payal')).toEqual({ ok: false, reason: 'missing' });
    service.add('item:payal');
    expect(service.use('item:payal')).toEqual({ ok: false, reason: 'no-use' });
    expect(heard).toEqual(['used item:nail driveNail']);
  });

  it('leaves the store alone when nothing changes', () => {
    const { service, store } = setup();
    const before = store.getState();
    expect(service.spend('item:cell')).toBe(false);
    service.remove('item:cell');
    expect(store.getState()).toBe(before);
  });
});
