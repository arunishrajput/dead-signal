import { Group, SpotLight } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { createVolumetrics, lightsHaze } from './volumetric';

const SETTINGS = {
  maxLights: 4,
  maxDistanceM: 60,
  anisotropy: 0.35,
  intensity: 1,
  nearM: 0.3,
  inlineSamples: 3,
};

const spot = (x: number, haze?: boolean): SpotLight => {
  const light = new SpotLight(0xffffff, 10, 6, 1, 0.5);
  light.position.set(x, 3, 0);
  if (haze !== undefined) light.userData.haze = haze;
  return light;
};

describe('volumetric light packing (P10.5b)', () => {
  it('packs the lights that haze first, the rest after them for the particles', () => {
    const v = createVolumetrics(SETTINGS);
    const scene = new Group();
    const torch = spot(0);
    const pool = new Group();
    const inside = spot(1, false);
    const street = spot(2, true);
    pool.add(inside, street);
    scene.add(torch, pool);
    v.register(pool);
    v.register(torch);
    v.effect.beforeRender?.();
    expect(v.packed).toBe(3);
    expect(v.hazed).toBe(2);
    expect(v.lights.count.value).toBe(3);
    // The interior lamp seen from outside lights only the particles; in its room, the haze too.
    inside.userData.haze = true;
    v.effect.beforeRender?.();
    expect(v.hazed).toBe(3);
    expect(lightsHaze(torch)).toBe(true);
    expect(lightsHaze(spot(0, false))).toBe(false);
  });

  it('keeps to the most lights, unlit or hidden ones left out', () => {
    const v = createVolumetrics({ ...SETTINGS, maxLights: 2 });
    const pool = new Group();
    const dark = spot(0);
    dark.intensity = 0;
    pool.add(dark, spot(1, false), spot(2), spot(3));
    new Group().add(pool);
    v.register(pool);
    v.effect.beforeRender?.();
    // The two hazing lights fill it; the plain one doesn't fit.
    expect(v.packed).toBe(2);
    expect(v.hazed).toBe(2);
  });
});
