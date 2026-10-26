import { Group, Scene, SpotLight } from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS } from '../quality';
import { createVolumetrics } from './volumetric';

const SETTINGS = {
  maxLights: 3,
  maxDistanceM: 60,
  anisotropy: 0.35,
  intensity: 1,
  nearM: 1,
  inlineSamples: 3,
};

function lit(intensity = 100): SpotLight {
  const light = new SpotLight(0xffffff, intensity);
  light.distance = 20;
  return light;
}

describe('createVolumetrics', () => {
  it('packs the visible, lit, placed lights once a frame', () => {
    const v = createVolumetrics(SETTINGS);
    const scene = new Scene();
    const on = lit();
    const off = lit(0);
    const hidden = lit();
    hidden.visible = false;
    const loose = lit(); // not in the scene
    scene.add(on, off, hidden);
    for (const light of [on, off, hidden, loose]) v.register(light);
    v.effect.beforeRender?.();
    expect(v.packed).toBe(1);
  });

  it('takes the lit spot lights of a group (a light pool), up to its maximum', () => {
    const v = createVolumetrics(SETTINGS);
    const scene = new Scene();
    const pool = new Group();
    pool.add(lit(), lit(0), lit(), lit(), lit(), new Group());
    scene.add(pool);
    const remove = v.register(pool);
    v.effect.beforeRender?.();
    expect(v.packed).toBe(3);
    remove();
    v.effect.beforeRender?.();
    expect(v.packed).toBe(0);
  });

  it('runs on every tier, and leaves the colour alone without a scene pass', () => {
    const v = createVolumetrics(SETTINGS);
    expect(v.effect.tiers).toEqual(['low', 'medium', 'high', 'ultra']);
    expect(v.effect.stage).toBe('hdr');
    const input = {} as Parameters<typeof v.effect.build>[0];
    const ctx = { backend: 'webgpu' as const, quality: QUALITY_PRESETS.high };
    expect(v.effect.build(input, ctx)).toBe(input);
  });
});
