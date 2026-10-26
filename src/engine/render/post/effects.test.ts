import { describe, expect, it } from 'vitest';
import { QUALITY_PRESETS, QUALITY_TIERS } from '../quality';
import { createAntiAliasingEffect, spatialAntiAliasing } from './aa';
import { createAoEffect } from './ao';
import { createBloomEffect, softKneeShare } from './bloom';
import { createTraaEffect } from './traa';

const AO = {
  radiusM: 1,
  intensity: 2,
  bias: 0.05,
  strength: 1,
  fadeStartM: 25,
  fadeEndM: 45,
  blurSharpness: 2,
};
const BLOOM = { strength: 1, radius: 0.5, threshold: 0.8, knee: 0.4, resolution: 0.5 };

describe('post effect tiers', () => {
  it('follow the presets: AO on High and Ultra, bloom from Medium (PRD §6.1)', () => {
    expect(createAoEffect(AO).tiers).toEqual(['high', 'ultra']);
    expect(createBloomEffect(BLOOM).tiers).toEqual(['medium', 'high', 'ultra']);
    for (const tier of QUALITY_TIERS) {
      expect(createAoEffect(AO).tiers.includes(tier)).toBe(QUALITY_PRESETS[tier].post.ao !== null);
    }
  });

  it('anti-alias each tier its own way: none, FXAA, SMAA, then TRAA asking for velocity', () => {
    const aa = createAntiAliasingEffect();
    const traa = createTraaEffect();
    expect(traa.tiers).toEqual(['ultra']);
    expect(Object.keys(traa.sceneOutputs?.(QUALITY_PRESETS.ultra) ?? {})).toEqual(['velocity']);
    const runs = (tier: keyof typeof QUALITY_PRESETS, backend: 'webgpu' | 'webgl') =>
      [aa, traa]
        .filter((e) => e.tiers.includes(tier))
        .filter((e) => e.runsOn?.(QUALITY_PRESETS[tier], backend) ?? true)
        .map((e) => e.id);
    expect(runs('low', 'webgpu')).toEqual([]);
    expect(runs('medium', 'webgl')).toEqual(['aa']);
    expect(runs('high', 'webgpu')).toEqual(['aa']);
    expect(runs('ultra', 'webgpu')).toEqual(['traa']);
    // P8.7: TRAA's copies cost 3× on WebGL; SMAA stands in there.
    expect(runs('ultra', 'webgl')).toEqual(['aa']);
    expect(spatialAntiAliasing('traa', 'webgl')).toBe('smaa');
    expect(spatialAntiAliasing('traa', 'webgpu')).toBeNull();
  });

  it('give Ultra the higher-quality AO', () => {
    const high = QUALITY_PRESETS.high.post.ao;
    const ultra = QUALITY_PRESETS.ultra.post.ao;
    expect(ultra?.resolution).toBeGreaterThan(high?.resolution ?? 1);
    expect(ultra?.samples).toBeGreaterThan(high?.samples ?? 99);
  });

  it('expose their parameters as uniforms, so tuning never rebuilds', () => {
    const bloom = createBloomEffect(BLOOM);
    bloom.params.threshold.value = 2;
    expect(bloom.params.threshold.value).toBe(2);
    expect(createAoEffect(AO).params.strength.value).toBe(1);
  });
});

describe('softKneeShare', () => {
  it('passes nothing below the knee and almost everything far above the threshold', () => {
    expect(softKneeShare(0.3, 0.8, 0.4)).toBe(0);
    expect(softKneeShare(0.4, 0.8, 0.4)).toBe(0);
    expect(softKneeShare(10, 0.8, 0.4)).toBeCloseTo(0.92, 2);
  });

  it('eases in through the knee without a step at the threshold', () => {
    const below = softKneeShare(0.79, 0.8, 0.4);
    const at = softKneeShare(0.8, 0.8, 0.4);
    const above = softKneeShare(0.81, 0.8, 0.4);
    expect(below).toBeGreaterThan(0);
    expect(at - below).toBeLessThan(0.02);
    expect(above - at).toBeLessThan(0.02);
    let last = 0;
    for (let l = 0.4; l < 3; l += 0.05) {
      const share = softKneeShare(l, 0.8, 0.4) * l;
      expect(share).toBeGreaterThanOrEqual(last);
      last = share;
    }
  });
});
