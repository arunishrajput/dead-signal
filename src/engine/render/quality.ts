import type { StoreApi } from 'zustand/vanilla';
import { createStore } from 'zustand/vanilla';
import type { Backend } from './backend';
import type { Capabilities } from './capabilities';

/** Quality tiers (PRD §6.1, ARCHITECTURE §9.5). */
export const QUALITY_TIERS = ['low', 'medium', 'high', 'ultra'] as const;
export type QualityTier = (typeof QUALITY_TIERS)[number];

export type AntiAliasing = 'none' | 'fxaa' | 'smaa' | 'traa';

/** Every per-tier knob. Systems read theirs from the active settings and subscribe to changes. */
export type QualitySettings = {
  readonly tier: QualityTier;
  /** Internal render scale, multiplied into the pixel ratio. */
  readonly renderScale: number;
  /**
   * Cap on `devicePixelRatio` before scaling. Not in the PRD table: without it a 2× laptop panel
   * renders 4× the pixels of the 1080p reference the budgets assume.
   */
  readonly maxPixelRatio: number;
  readonly budgets: {
    readonly drawCalls: Readonly<Record<Backend, number>>;
    readonly trianglesM: number;
    readonly textureMemoryMb: number;
  };
  readonly shadows: {
    readonly sunCascades: number;
    readonly sunMapSize: number;
    /** How far from the camera the sun/moon cascades reach, m (beyond: no key-light shadows). */
    readonly sunDistanceM: number;
    /** Where each cascade ends, as fractions of `sunDistanceM` (ascending, the last 1). */
    readonly sunSplits: readonly number[];
    /**
     * How many of the nearest cascades vegetation casts into (its LOD0 range must fit in them;
     * each cascade redraws every vegetation bucket).
     */
    readonly vegetationCascades: number;
    readonly localShadowLights: number;
    /** Whether trees and scattered props cast sun shadows (their shadow draws are many). */
    readonly vegetation: boolean;
  };
  /**
   * Local lamps lit at once (the light manager's pool, P6.6: every pool light is shaded in every
   * lit pixel, lit or not). Their shadowed share is `shadows.localShadowLights` less the torch's.
   */
  readonly localLights: number;
  /** Chunk rings of 64 m chunks. */
  readonly viewDistanceRings: number;
  readonly vegetation: { readonly density: number; readonly grassRadiusM: number };
  /**
   * Volumetric light samples per light (0: a few inline at full resolution, P7.3) and the
   * resolution scale of its render target.
   */
  readonly volumetricFog: { readonly steps: number; readonly resolution: number };
  /** Rain (P7.4): drops in the volume round the camera at full rain, and the splash pool. */
  readonly rain: { readonly drops: number; readonly splashes: number };
  /**
   * Ambient particles (P7.7): fireflies and dust motes round the camera, drip spots on nearby
   * eaves, and layers of mist sheets over the river.
   */
  readonly particles: {
    readonly fireflies: number;
    readonly dust: number;
    readonly drips: number;
    readonly mistLayers: number;
  };
  readonly post: {
    readonly bloom: boolean;
    /**
     * Screen-space AO (P8.1): its render targets' resolution scale and samples a pixel, or `null`
     * for none.
     */
    readonly ao: { readonly resolution: number; readonly samples: number } | null;
    readonly chromaticAberration: boolean;
    readonly motionBlur: boolean;
    readonly antiAliasing: AntiAliasing;
  };
};

/**
 * Shadow maps one lit material may sample (sun cascades + local shadow lights): every one is a
 * texture in the fragment stage, and WebGPU's default `maxSampledTexturesPerShaderStage` (and
 * WebGL2's usual 16 texture units) is 16; the near terrain samples 10 others (splat layers, the
 * environment). P6.8: Ultra's 4 cascades + 5 local shadows came to 19, and its pipelines failed.
 */
export const MAX_SHADOW_MAPS = 6;

/** PRD §6.1, one column per tier. Change the PRD and this table together. */
export const QUALITY_PRESETS: Readonly<Record<QualityTier, QualitySettings>> = {
  low: {
    tier: 'low',
    renderScale: 0.67,
    maxPixelRatio: 1,
    budgets: { drawCalls: { webgpu: 150, webgl: 120 }, trianglesM: 0.8, textureMemoryMb: 256 },
    shadows: {
      sunCascades: 1,
      sunMapSize: 1024,
      sunDistanceM: 40,
      sunSplits: [1],
      vegetationCascades: 0,
      localShadowLights: 0,
      vegetation: false,
    },
    localLights: 2,
    viewDistanceRings: 3,
    vegetation: { density: 0.4, grassRadiusM: 20 },
    // P8.7: 64 steps at full resolution cost 7.8 ms at 1080p; TRAA accumulates the jitter.
    volumetricFog: { steps: 32, resolution: 0.75 },
    rain: { drops: 2500, splashes: 96 },
    particles: { fireflies: 60, dust: 600, drips: 64, mistLayers: 1 },
    post: {
      bloom: false,
      ao: null,
      chromaticAberration: false,
      motionBlur: false,
      antiAliasing: 'none',
    },
  },
  medium: {
    tier: 'medium',
    renderScale: 0.8,
    maxPixelRatio: 1,
    budgets: { drawCalls: { webgpu: 250, webgl: 200 }, trianglesM: 1.5, textureMemoryMb: 512 },
    shadows: {
      sunCascades: 2,
      sunMapSize: 2048,
      sunDistanceM: 60,
      sunSplits: [0.47, 1],
      vegetationCascades: 1,
      localShadowLights: 1,
      vegetation: true,
    },
    localLights: 4,
    viewDistanceRings: 4,
    vegetation: { density: 0.6, grassRadiusM: 35 },
    // P8.7: 64 steps at full resolution cost 7.8 ms at 1080p; TRAA accumulates the jitter.
    volumetricFog: { steps: 32, resolution: 0.75 },
    rain: { drops: 5000, splashes: 160 },
    particles: { fireflies: 100, dust: 1200, drips: 96, mistLayers: 1 },
    post: {
      bloom: true,
      ao: null,
      chromaticAberration: false,
      motionBlur: false,
      antiAliasing: 'fxaa',
    },
  },
  high: {
    tier: 'high',
    renderScale: 1,
    maxPixelRatio: 1.5,
    budgets: { drawCalls: { webgpu: 400, webgl: 300 }, trianglesM: 2.5, textureMemoryMb: 768 },
    shadows: {
      sunCascades: 3,
      sunMapSize: 2048,
      sunDistanceM: 90,
      sunSplits: [0.15, 0.45, 1],
      vegetationCascades: 2,
      localShadowLights: 3,
      vegetation: true,
    },
    localLights: 6,
    viewDistanceRings: 5,
    vegetation: { density: 0.85, grassRadiusM: 55 },
    // P8.7: 64 steps at full resolution cost 7.8 ms at 1080p; TRAA accumulates the jitter.
    volumetricFog: { steps: 32, resolution: 0.75 },
    rain: { drops: 8000, splashes: 256 },
    particles: { fireflies: 160, dust: 2000, drips: 128, mistLayers: 2 },
    post: {
      bloom: true,
      ao: { resolution: 0.5, samples: 12 },
      chromaticAberration: true,
      motionBlur: false,
      antiAliasing: 'smaa',
    },
  },
  ultra: {
    tier: 'ultra',
    renderScale: 1,
    maxPixelRatio: 2,
    budgets: { drawCalls: { webgpu: 600, webgl: 450 }, trianglesM: 4, textureMemoryMb: 1200 },
    shadows: {
      sunCascades: 4,
      sunMapSize: 4096,
      sunDistanceM: 140,
      sunSplits: [0.08, 0.38, 0.62, 1],
      vegetationCascades: 2,
      // Not the PRD's first 5: see MAX_SHADOW_MAPS.
      localShadowLights: 2,
      vegetation: true,
    },
    localLights: 8,
    viewDistanceRings: 6,
    vegetation: { density: 1, grassRadiusM: 80 },
    // P8.7: 64 steps at full resolution cost 7.8 ms at 1080p; TRAA accumulates the jitter.
    volumetricFog: { steps: 32, resolution: 0.75 },
    rain: { drops: 12000, splashes: 320 },
    particles: { fireflies: 240, dust: 3000, drips: 192, mistLayers: 2 },
    post: {
      bloom: true,
      // The PRD's "higher-quality AO": full resolution, more samples.
      ao: { resolution: 1, samples: 16 },
      chromaticAberration: true,
      // PRD: optional on Ultra; a player setting turns it on.
      motionBlur: false,
      antiAliasing: 'traa',
    },
  },
};

/**
 * A first guess from the adapter and memory, replaced by a short benchmark in P8 (§9.5).
 * Never picks Ultra: that tier is opt-in.
 */
export function detectQualityTier(caps: Pick<Capabilities, 'gpu' | 'deviceMemoryGb'>): QualityTier {
  const gpu = caps.gpu;
  if (gpu?.isFallbackAdapter) return 'low';
  if (caps.deviceMemoryGb !== null && caps.deviceMemoryGb <= 4) return 'low';
  const vendor = gpu?.vendor.toLowerCase() ?? '';
  // Apple silicon (M1 = the PRD's High reference) and discrete NVIDIA/AMD parts.
  if (vendor === 'apple' || vendor === 'nvidia' || vendor === 'amd') return 'high';
  if (vendor === 'qualcomm' || vendor === 'arm') return 'low';
  // Intel integrated, unknown vendors, and browsers without WebGPU (no adapter info): middle ground.
  return 'medium';
}

export type QualityInput = {
  /** `?quality=` pins the tier for the session. */
  readonly flag: QualityTier | undefined;
  readonly setting: 'auto' | QualityTier;
  readonly detected: QualityTier;
};

/** `?quality` flag > player setting > detected. Pure. */
export function resolveQualityTier({ flag, setting, detected }: QualityInput): QualityTier {
  return flag ?? (setting === 'auto' ? detected : setting);
}

/** Pixel ratio for the renderer: the device ratio, capped per tier, times the render scale. */
export function effectivePixelRatio(devicePixelRatio: number, settings: QualitySettings): number {
  return Math.min(devicePixelRatio, settings.maxPixelRatio) * settings.renderScale;
}

export type QualityState = {
  readonly settings: QualitySettings;
  setTier(tier: QualityTier): void;
};

export type QualityStore = StoreApi<QualityState>;

/** The active quality settings; subscribe to react to tier changes at runtime. */
export function createQualityStore(tier: QualityTier): QualityStore {
  return createStore<QualityState>()((set, get) => ({
    settings: QUALITY_PRESETS[tier],
    setTier: (next) => {
      if (get().settings.tier !== next) set({ settings: QUALITY_PRESETS[next] });
    },
  }));
}
