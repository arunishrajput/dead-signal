import { describe, expect, it, vi } from 'vitest';
import type { GpuInfo } from './capabilities';
import {
  createQualityStore,
  detectQualityTier,
  effectivePixelRatio,
  MAX_SHADOW_MAPS,
  QUALITY_PRESETS,
  QUALITY_TIERS,
  resolveQualityTier,
} from './quality';

const gpu = (vendor: string, isFallbackAdapter = false): GpuInfo => ({
  vendor,
  architecture: '',
  description: '',
  isFallbackAdapter,
});

describe('detectQualityTier', () => {
  it.each([
    ['apple', 'high'],
    ['nvidia', 'high'],
    ['amd', 'high'],
    ['intel', 'medium'],
    ['qualcomm', 'low'],
    ['', 'medium'],
  ] as const)('maps vendor %j to %s', (vendor, tier) => {
    expect(detectQualityTier({ gpu: gpu(vendor), deviceMemoryGb: 8 })).toBe(tier);
  });

  it('picks low for software adapters and low-memory devices', () => {
    expect(detectQualityTier({ gpu: gpu('google', true), deviceMemoryGb: 8 })).toBe('low');
    expect(detectQualityTier({ gpu: gpu('nvidia'), deviceMemoryGb: 4 })).toBe('low');
  });

  it('picks medium without any adapter info and never picks ultra', () => {
    expect(detectQualityTier({ gpu: null, deviceMemoryGb: null })).toBe('medium');
  });
});

describe('resolveQualityTier', () => {
  it('prefers the flag, then the setting, then the detected tier', () => {
    expect(resolveQualityTier({ flag: 'low', setting: 'ultra', detected: 'high' })).toBe('low');
    expect(resolveQualityTier({ flag: undefined, setting: 'ultra', detected: 'high' })).toBe(
      'ultra',
    );
    expect(resolveQualityTier({ flag: undefined, setting: 'auto', detected: 'medium' })).toBe(
      'medium',
    );
  });
});

describe('effectivePixelRatio', () => {
  it('caps the device ratio per tier and applies the render scale', () => {
    expect(effectivePixelRatio(2, QUALITY_PRESETS.low)).toBeCloseTo(0.67);
    expect(effectivePixelRatio(2, QUALITY_PRESETS.medium)).toBeCloseTo(0.8);
    expect(effectivePixelRatio(2, QUALITY_PRESETS.high)).toBe(1.5);
    expect(effectivePixelRatio(1, QUALITY_PRESETS.high)).toBe(1);
    expect(effectivePixelRatio(2, QUALITY_PRESETS.ultra)).toBe(2);
  });
});

describe('quality presets', () => {
  it('match the PRD §6.1 headline numbers and grow monotonically', () => {
    expect(QUALITY_TIERS.map((t) => QUALITY_PRESETS[t].renderScale)).toEqual([0.67, 0.8, 1, 1]);
    expect(QUALITY_TIERS.map((t) => QUALITY_PRESETS[t].viewDistanceRings)).toEqual([3, 4, 5, 6]);
    // PRD §6.1 shadow setup: Low has no vegetation shadows (P5.8).
    expect(QUALITY_TIERS.map((t) => QUALITY_PRESETS[t].shadows.vegetation)).toEqual([
      false,
      true,
      true,
      true,
    ]);
    for (const [i, tier] of QUALITY_TIERS.entries()) {
      expect(QUALITY_PRESETS[tier].tier).toBe(tier);
      const prev = QUALITY_TIERS[i - 1];
      if (!prev) continue;
      const a = QUALITY_PRESETS[prev];
      const b = QUALITY_PRESETS[tier];
      expect(b.budgets.trianglesM).toBeGreaterThan(a.budgets.trianglesM);
      expect(b.budgets.drawCalls.webgl).toBeGreaterThan(a.budgets.drawCalls.webgl);
      expect(b.budgets.drawCalls.webgpu).toBeGreaterThan(b.budgets.drawCalls.webgl);
      expect(b.vegetation.grassRadiusM).toBeGreaterThan(a.vegetation.grassRadiusM);
      expect(b.particles.fireflies).toBeGreaterThanOrEqual(a.particles.fireflies);
      expect(b.particles.dust).toBeGreaterThanOrEqual(a.particles.dust);
      expect(b.particles.mistLayers).toBeGreaterThanOrEqual(a.particles.mistLayers);
    }
  });
});

describe('shadow maps', () => {
  it('stay within what one material may sample on every tier', () => {
    for (const tier of QUALITY_TIERS) {
      const s = QUALITY_PRESETS[tier].shadows;
      expect(s.sunCascades + s.localShadowLights, tier).toBeLessThanOrEqual(MAX_SHADOW_MAPS);
    }
  });
});

describe('local lights', () => {
  it('grow with the tier and always leave the torch its shadow', () => {
    expect(QUALITY_TIERS.map((t) => QUALITY_PRESETS[t].localLights)).toEqual([2, 4, 6, 8]);
    for (const tier of QUALITY_TIERS) {
      const p = QUALITY_PRESETS[tier];
      expect(Math.max(0, p.shadows.localShadowLights - 1)).toBeLessThanOrEqual(p.localLights);
    }
  });
});

describe('sun shadow cascades', () => {
  it('split each tier’s reach into its cascade count, vegetation in the nearest ones', () => {
    expect(QUALITY_TIERS.map((t) => QUALITY_PRESETS[t].shadows.sunCascades)).toEqual([1, 2, 3, 4]);
    for (const tier of QUALITY_TIERS) {
      const s = QUALITY_PRESETS[tier].shadows;
      expect(s.sunSplits).toHaveLength(s.sunCascades);
      expect(s.sunSplits.at(-1)).toBe(1);
      for (let i = 1; i < s.sunSplits.length; i++) {
        expect(s.sunSplits[i]).toBeGreaterThan(s.sunSplits[i - 1] as number);
      }
      expect(s.vegetationCascades).toBeLessThanOrEqual(s.sunCascades);
      expect(s.vegetationCascades > 0).toBe(s.vegetation);
    }
  });
});

describe('quality store', () => {
  it('switches presets and notifies only on a real change', () => {
    const store = createQualityStore('high');
    const listener = vi.fn();
    store.subscribe(listener);
    store.getState().setTier('high');
    expect(listener).not.toHaveBeenCalled();
    store.getState().setTier('low');
    expect(store.getState().settings).toBe(QUALITY_PRESETS.low);
    expect(listener).toHaveBeenCalledOnce();
  });
});
