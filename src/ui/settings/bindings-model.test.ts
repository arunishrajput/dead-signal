import { ACTIONS, DEFAULT_BINDINGS, MAX_BINDINGS_PER_ACTION } from '@content/input/bindings';
import { en } from '@content/strings/en';
import type { InputCode } from '@engine/input';
import { actionBindings } from '@game/input/game-input';
import { createSettingsStore } from '@game/stores/settings.store';
import { describe, expect, it } from 'vitest';
import {
  addPatch,
  codeLabel,
  conflicts,
  effectiveBindings,
  firstPad,
  isOverridden,
  isRiskyKey,
  keyCode,
  mouseCode,
  otherUsers,
  PAD_ORDER,
  padCode,
  removePatch,
  resetAllPatch,
  resetPatch,
  setPatch,
  wheelCode,
} from './bindings-model';

describe('codeLabel', () => {
  it('reads keys, mouse buttons, the wheel and pad buttons', () => {
    expect(codeLabel('key:KeyW')).toBe('W');
    expect(codeLabel('key:Digit1')).toBe('1');
    expect(codeLabel('key:Space')).toBe('Space');
    expect(codeLabel('key:ShiftLeft')).toBe('Left Shift');
    expect(codeLabel('key:ArrowUp')).toBe('Up arrow');
    expect(codeLabel('key:Numpad4')).toBe('Num 4');
    expect(codeLabel('key:NumpadEnter')).toBe('Num Enter');
    expect(codeLabel('key:F5')).toBe('F5');
    expect(codeLabel('key:PageUp')).toBe('Page Up');
    expect(codeLabel('mouse:0')).toBe('Left mouse');
    expect(codeLabel('mouse:2')).toBe('Right mouse');
    expect(codeLabel('wheel:up')).toBe('Wheel up');
    expect(codeLabel('pad:a')).toBe('Pad A');
    expect(codeLabel('pad:up')).toBe('D-pad up');
  });

  it('names every default binding and every action', () => {
    for (const action of ACTIONS) {
      expect(en.settings.controls.actions[action]).toBeTruthy();
      for (const code of DEFAULT_BINDINGS[action]) {
        const label = codeLabel(code);
        expect(label).not.toContain(':');
        expect(label.length).toBeGreaterThan(0);
      }
    }
  });
});

describe('captured inputs', () => {
  it('turns keys into codes, but never Esc or an empty code', () => {
    expect(keyCode('KeyJ')).toBe('key:KeyJ');
    expect(keyCode('Tab')).toBe('key:Tab');
    expect(keyCode('Escape')).toBeNull();
    expect(keyCode('')).toBeNull();
  });

  it('turns mouse buttons, wheel notches and pad buttons into codes', () => {
    expect(mouseCode(1)).toBe('mouse:1');
    expect(mouseCode(7)).toBeNull();
    expect(wheelCode(-120)).toBe('wheel:up');
    expect(wheelCode(3)).toBe('wheel:down');
    expect(wheelCode(0)).toBeNull();
    expect(padCode(0)).toBe('pad:a');
    expect(padCode(12)).toBe('pad:up');
    expect(padCode(9)).toBeNull(); // Start: reserved (cancels a capture)
    expect(padCode(16)).toBeNull(); // Home: the system's
    expect(padCode(40)).toBeNull();
  });

  it('only makes codes the settings schema keeps', () => {
    const codes = [
      keyCode('KeyJ'),
      keyCode('IntlBackslash'),
      mouseCode(4),
      wheelCode(1),
      ...PAD_ORDER.map((_, i) => padCode(i)),
    ].filter((c) => c !== null);
    for (const code of codes) {
      const store = createSettingsStore();
      store.getState().update({ bindings: { jump: [code] } });
      expect(store.getState().bindings.jump).toEqual([code]);
    }
  });
});

describe('effective bindings and patches', () => {
  it('match what the game resolves', () => {
    const overrides = { jump: ['key:KeyJ'] as const, map: [] as const };
    const effective = effectiveBindings(overrides);
    for (const action of ACTIONS) {
      expect(effective[action]).toEqual(actionBindings(overrides, action));
    }
    expect(effective.map).toEqual([]);
  });

  it('adds a code at the end, refusing duplicates and full lists', () => {
    const effective = effectiveBindings({});
    expect(addPatch(effective, 'jump', 'key:KeyJ')).toEqual({
      jump: [...DEFAULT_BINDINGS.jump, 'key:KeyJ'],
    });
    expect(addPatch(effective, 'jump', 'key:Space')).toBeNull();
    const codes: InputCode[] = ['key:KeyA', 'key:KeyB', 'key:KeyC', 'key:KeyD', 'key:KeyE'];
    const full = effectiveBindings({ jump: codes.slice(0, MAX_BINDINGS_PER_ACTION) });
    expect(addPatch(full, 'jump', 'key:KeyZ')).toBeNull();
  });

  it('removes a code, and may leave an action unbound', () => {
    const effective = effectiveBindings({ map: ['key:KeyM'] });
    expect(removePatch(effective, 'moveForward', 'key:ArrowUp')).toEqual({
      moveForward: ['key:KeyW'],
    });
    expect(removePatch(effective, 'map', 'key:KeyM')).toEqual({ map: [] });
  });

  it('stores no override when a list comes back to its default', () => {
    expect(setPatch('jump', DEFAULT_BINDINGS.jump)).toEqual({ jump: undefined });
    const effective = effectiveBindings({ jump: [...DEFAULT_BINDINGS.jump, 'key:KeyJ'] });
    expect(removePatch(effective, 'jump', 'key:KeyJ')).toEqual({ jump: undefined });
  });

  it('resets one action, or all of them, through the store', () => {
    const store = createSettingsStore();
    const update = store.getState().update;
    update({ bindings: { jump: ['key:KeyJ'], map: [] } });
    expect(isOverridden(store.getState().bindings, 'jump')).toBe(true);
    update({ bindings: resetPatch('jump') });
    expect(store.getState().bindings).toEqual({ map: [] });
    update({ bindings: { jump: ['key:KeyJ'] } });
    update({ bindings: resetAllPatch() });
    expect(store.getState().bindings).toEqual({});
    for (const action of ACTIONS)
      expect(isOverridden(store.getState().bindings, action)).toBe(false);
  });
});

describe('conflicts', () => {
  it('are none with the defaults', () => {
    expect(conflicts(effectiveBindings({})).size).toBe(0);
  });

  it('list every action sharing a code', () => {
    const effective = effectiveBindings({ jump: ['key:Space', 'key:KeyC'] });
    const found = conflicts(effective);
    expect(found.get('key:KeyC')).toEqual(['crouch', 'jump']);
    expect(otherUsers(found, 'key:KeyC', 'jump')).toEqual(['crouch']);
    expect(otherUsers(found, 'key:Space', 'jump')).toEqual([]);
  });
});

describe('risky keys', () => {
  it('are Ctrl and the OS key', () => {
    expect(isRiskyKey('key:ControlLeft')).toBe(true);
    expect(isRiskyKey('key:MetaRight')).toBe(true);
    expect(isRiskyKey('key:ShiftLeft')).toBe(false);
  });
});

describe('firstPad', () => {
  const pad = (connected: boolean, mapping: string) => ({
    connected,
    mapping,
    axes: [],
    buttons: [],
  });

  it('prefers a connected standard pad', () => {
    const odd = pad(true, '');
    const standard = pad(true, 'standard');
    expect(firstPad([null, odd, standard])).toBe(standard);
    expect(firstPad([pad(false, 'standard'), odd])).toBe(odd);
    expect(firstPad([])).toBeNull();
  });
});
