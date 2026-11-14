import { describe, expect, it } from 'vitest';
import { nextOverlay, pausesWorld, wantsCursor } from './overlay';
import {
  applyOverlayAction,
  closeOverlay,
  createOverlayStore,
  navigate,
  openOverlay,
} from './overlay.store';

const JHOLA = { id: 'jhola', subject: null } as const;
const MAP = { id: 'map', subject: null } as const;
const EXAMINE = { id: 'examine', subject: 'item:payal' } as const;

describe('overlay transitions', () => {
  it('toggles the jhola, also from the map', () => {
    expect(nextOverlay(null, 'inventory')).toEqual(JHOLA);
    expect(nextOverlay(JHOLA, 'inventory')).toBeNull();
    expect(nextOverlay(MAP, 'inventory')).toEqual(JHOLA);
    // Not over examine or a document.
    expect(nextOverlay(EXAMINE, 'inventory')).toBe(EXAMINE);
  });

  it('toggles the diary like the jhola (P15.1)', () => {
    const DIARY = { id: 'journal', subject: null } as const;
    expect(nextOverlay(null, 'journal')).toEqual(DIARY);
    expect(nextOverlay(DIARY, 'journal')).toBeNull();
    expect(nextOverlay(MAP, 'journal')).toEqual(DIARY);
    expect(nextOverlay(JHOLA, 'journal')).toBe(JHOLA);
    expect(nextOverlay(DIARY, 'escape')).toBeNull();
    expect(pausesWorld(DIARY) && wantsCursor(DIARY)).toBe(true);
  });

  it('toggles the map only over nothing', () => {
    expect(nextOverlay(null, 'map')).toEqual(MAP);
    expect(nextOverlay(MAP, 'map')).toBeNull();
    expect(nextOverlay(JHOLA, 'map')).toBe(JHOLA);
  });

  it('Esc closes, back to the jhola from examine opened there', () => {
    expect(nextOverlay(JHOLA, 'escape')).toBeNull();
    expect(nextOverlay(EXAMINE, 'escape', 'jhola')).toEqual(JHOLA);
    expect(nextOverlay(EXAMINE, 'escape', null)).toBeNull();
    expect(nextOverlay(null, 'escape')).toBeNull();
  });

  it('pauses the world and frees the pointer for all but the map', () => {
    expect(pausesWorld(JHOLA) && wantsCursor(JHOLA)).toBe(true);
    expect(pausesWorld(EXAMINE) && wantsCursor(EXAMINE)).toBe(true);
    expect(pausesWorld(MAP) || wantsCursor(MAP)).toBe(false);
    expect(pausesWorld(null) || wantsCursor(null)).toBe(false);
  });
});

describe('overlay store', () => {
  it('remembers where examine was opened from and returns there', () => {
    const store = createOverlayStore();
    applyOverlayAction(store, 'inventory');
    openOverlay(store, 'examine', 'item:payal');
    expect(store.getState()).toMatchObject({ open: EXAMINE, from: 'jhola' });
    applyOverlayAction(store, 'escape');
    expect(store.getState()).toMatchObject({ open: JHOLA, from: null });
    closeOverlay(store);
    expect(store.getState().open).toBeNull();
  });

  it('counts navigation so a repeat still changes the store', () => {
    const store = createOverlayStore();
    navigate(store, 'down');
    navigate(store, 'down');
    expect(store.getState().nav).toEqual({ seq: 2, dir: 'down' });
  });
});
