import { describe, expect, it } from 'vitest';
import type { Bindings } from './bindings';
import { resolveBindings } from './bindings';
import { isInputCode } from './codes';

describe('isInputCode', () => {
  it('accepts keys, mouse buttons, wheel notches and standard pad buttons', () => {
    for (const code of ['key:KeyW', 'key:Digit1', 'key:F5', 'mouse:2', 'wheel:up', 'pad:lt']) {
      expect(isInputCode(code)).toBe(true);
    }
  });

  it('rejects malformed codes', () => {
    for (const code of ['KeyW', 'key:', 'key:1', 'key:Key W', 'mouse:5', 'pad:zz', 'wheel:left']) {
      expect(isInputCode(code)).toBe(false);
    }
    expect(isInputCode(3)).toBe(false);
    expect(isInputCode(null)).toBe(false);
  });
});

describe('resolveBindings', () => {
  const ACTIONS = ['jump', 'crouch'] as const;
  const DEFAULTS: Bindings<(typeof ACTIONS)[number]> = {
    jump: ['key:Space', 'pad:a'],
    crouch: ['key:KeyC'],
  };

  it('replaces the whole default list of a rebound action', () => {
    const resolved = resolveBindings(ACTIONS, DEFAULTS, { jump: ['key:KeyJ'] });
    expect(resolved).toEqual({ jump: ['key:KeyJ'], crouch: ['key:KeyC'] });
  });

  it('keeps defaults for missing or undefined overrides, and unbinds on an empty list', () => {
    expect(resolveBindings(ACTIONS, DEFAULTS, { jump: undefined })).toEqual(DEFAULTS);
    expect(resolveBindings(ACTIONS, DEFAULTS, { crouch: [] }).crouch).toEqual([]);
  });

  it('does not modify the defaults', () => {
    resolveBindings(ACTIONS, DEFAULTS, { jump: ['key:KeyJ'] });
    expect(DEFAULTS.jump).toEqual(['key:Space', 'pad:a']);
  });
});
