/**
 * Processing presets for `pnpm assets:build` (ASSETS.md §4). A manifest entry names one by key;
 * the schema checks the key exists for the entry's type. Change ASSETS.md §4 and this file together.
 */

/** KTX2 encodings: Basis ETC1S (small, lossy, for colour data) or UASTC + zstd (normals, hero). */
export type KtxEncoding = 'etc1s' | 'uastc';

export type TexturePreset = {
  /** Longest edge in px for albedo and ORM. Sources are downscaled, never upscaled. */
  readonly sizePx: number;
  /** Longest edge in px for the normal map ("Normals at 1K", ASSETS §4). */
  readonly normalSizePx: number;
  readonly albedo: KtxEncoding;
  readonly orm: KtxEncoding;
  readonly normal: KtxEncoding;
};

export const TEXTURE_PRESETS = {
  /** Far or minor surfaces. */
  'pbr-512': { sizePx: 512, normalSizePx: 512, albedo: 'etc1s', orm: 'etc1s', normal: 'uastc' },
  /** The default for world materials. */
  'pbr-1k': { sizePx: 1024, normalSizePx: 1024, albedo: 'etc1s', orm: 'etc1s', normal: 'uastc' },
  /** Hero surfaces seen up close: UASTC colour at 2K, normals stay 1K. */
  'pbr-2k-hero': {
    sizePx: 2048,
    normalSizePx: 1024,
    albedo: 'uastc',
    orm: 'uastc',
    normal: 'uastc',
  },
} as const satisfies Record<string, TexturePreset>;

export type ModelPreset = {
  /**
   * The LOD chain as triangle ratios of LOD0, e.g. `[1, 0.5, 0.25]` writes `<id>.glb`,
   * `<id>-lod1.glb`, `<id>-lod2.glb` (meshopt simplify).
   */
  readonly lods: readonly number[];
  /** Simplifier error bound (fraction of the mesh extent) for LOD1+. */
  readonly lodError: number;
  /** Longest texture edge in px inside the glb. */
  readonly textureSizePx: number;
  /** Encoding of colour textures (base colour, ORM, emissive); normals always use UASTC. */
  readonly colorEncoding: KtxEncoding;
};

export const MODEL_PRESETS = {
  prop: { lods: [1], lodError: 0, textureSizePx: 1024, colorEncoding: 'etc1s' },
  'prop-lod': { lods: [1, 0.5, 0.25], lodError: 0.01, textureSizePx: 1024, colorEncoding: 'etc1s' },
  hero: { lods: [1], lodError: 0, textureSizePx: 2048, colorEncoding: 'uastc' },
  /** Scans capped by the entry's `maxTris`, with a coarse LOD1 for instanced scatter (P5.4). */
  'scan-lod': { lods: [1, 0.35], lodError: 0.05, textureSizePx: 1024, colorEncoding: 'etc1s' },
} as const satisfies Record<string, ModelPreset>;

export type HdriPreset = {
  /** Equirect width in px (height is half). ASSETS §4: ≤ 2K, night and dusk only. */
  readonly widthPx: number;
};

export const HDRI_PRESETS = {
  'hdri-1k': { widthPx: 1024 },
  'hdri-2k': { widthPx: 2048 },
} as const satisfies Record<string, HdriPreset>;

export type AudioPreset = {
  readonly channels: 1 | 2;
  readonly bitrateKbps: number;
  /** Integrated loudness target (EBU R128), before any in-game radio DSP. */
  readonly loudnessLufs: number;
};

export const AUDIO_PRESETS = {
  sfx: { channels: 1, bitrateKbps: 96, loudnessLufs: -18 },
  ambience: { channels: 2, bitrateKbps: 128, loudnessLufs: -23 },
  vo: { channels: 1, bitrateKbps: 80, loudnessLufs: -16 },
  // ASSETS §4 sets no music target yet; −20 sits between ambience and SFX until P9 mixes it.
  music: { channels: 2, bitrateKbps: 128, loudnessLufs: -20 },
} as const satisfies Record<string, AudioPreset>;

/**
 * The shipped audio container: Opus in WebM (P9.9a, ADR-0004: `scripts/audio/decode-check.ts`
 * decodes it sample-exact in Chromium and WebKit; WebKit keeps AAC's padding). AAC stays a switch.
 */
export type AudioFormat = 'opus-webm' | 'aac-m4a';
export const AUDIO_FORMAT: AudioFormat = 'opus-webm';

export type TexturePresetId = keyof typeof TEXTURE_PRESETS;
export type ModelPresetId = keyof typeof MODEL_PRESETS;
export type HdriPresetId = keyof typeof HDRI_PRESETS;
export type AudioPresetId = keyof typeof AUDIO_PRESETS;

/**
 * Encoder settings for KTX-Software's `ktx create` (P3.3 measurements on a 1K forest-floor set:
 * ETC1S albedo 200 KB, ETC1S ORM 143 KB, UASTC + zstd normal 1.3 MB; every encode is bit-exact
 * across runs). RDO only gained ~1 % on a noisy normal map, so normals skip it to keep quality;
 * UASTC colour maps keep a mild RDO pass.
 */
export const KTX_TUNING = {
  etc1s: { clevel: 2, qlevel: 128 },
  uastc: { quality: 2, colorRdoLambda: 1, zstdLevel: 18 },
  /** HDRIs: uncompressed RGBA16F (KTX2Loader → HalfFloatType on both backends) + zstd. */
  hdr: { format: 'R16G16B16A16_SFLOAT', zstdLevel: 19 },
} as const;

/** ffmpeg `loudnorm` (EBU R128, two-pass linear) limits shared by every audio preset. */
export const LOUDNORM = { truePeakDb: -1.5, loudnessRange: 11, sampleRateHz: 48_000 } as const;
