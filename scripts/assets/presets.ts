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
 * The shipped audio container. P9 decides it after a cross-browser `decodeAudioData` test
 * (ASSETS §4); until then the default plan is Opus in WebM, with AAC in .m4a as the fallback.
 */
export type AudioFormat = 'opus-webm' | 'aac-m4a';
export const AUDIO_FORMAT: AudioFormat = 'opus-webm';

export type TexturePresetId = keyof typeof TEXTURE_PRESETS;
export type ModelPresetId = keyof typeof MODEL_PRESETS;
export type HdriPresetId = keyof typeof HDRI_PRESETS;
export type AudioPresetId = keyof typeof AUDIO_PRESETS;
