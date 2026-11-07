import { describe, expect, it } from 'vitest';
import { cascadeLayers, lampShadowLayers, RENDER_LAYERS } from './layers';

const sees = (mask: number, layer: number): boolean => (mask & (1 << layer)) !== 0;

describe('render layers', () => {
  it('no cascade sees an interior, every cascade sees layer 0', () => {
    for (const vegetationCascades of [0, 1, 2]) {
      for (const cascade of [0, 1, 2, 3]) {
        const mask = cascadeLayers(cascade, vegetationCascades);
        expect(sees(mask, 0)).toBe(true);
        expect(sees(mask, RENDER_LAYERS.interior)).toBe(false);
      }
    }
  });

  it('vegetation and small casters cast into the near cascades only', () => {
    for (const layer of [RENDER_LAYERS.vegetation, RENDER_LAYERS.detail]) {
      expect(sees(cascadeLayers(0, 2), layer)).toBe(true);
      expect(sees(cascadeLayers(1, 2), layer)).toBe(true);
      expect(sees(cascadeLayers(2, 2), layer)).toBe(false);
      expect(sees(cascadeLayers(0, 0), layer)).toBe(false);
    }
  });

  it('a door leaf plugs its hole on every tier, Low too', () => {
    expect(sees(cascadeLayers(0, 0), RENDER_LAYERS.plug)).toBe(true);
    expect(sees(cascadeLayers(1, 2), RENDER_LAYERS.plug)).toBe(true);
    expect(sees(cascadeLayers(2, 2), RENDER_LAYERS.plug)).toBe(false);
  });

  it("isn't a mask three replaces: every cascade sees more than layer 0", () => {
    // three r186's shadow pass gives a camera on layer 0 alone the main camera's layers.
    for (const cascade of [0, 1, 2, 3]) {
      expect(cascadeLayers(cascade, 0) & 0xfffffffe).not.toBe(0);
    }
    expect(lampShadowLayers(false) & 0xfffffffe).not.toBe(0);
  });

  it("a lamp's shadow sees rooms and small casters, vegetation only when asked", () => {
    for (const vegetation of [false, true]) {
      const mask = lampShadowLayers(vegetation);
      expect(sees(mask, 0)).toBe(true);
      expect(sees(mask, RENDER_LAYERS.interior)).toBe(true);
      expect(sees(mask, RENDER_LAYERS.detail)).toBe(true);
      expect(sees(mask, RENDER_LAYERS.plug)).toBe(true);
      expect(sees(mask, RENDER_LAYERS.vegetation)).toBe(vegetation);
    }
  });
});
