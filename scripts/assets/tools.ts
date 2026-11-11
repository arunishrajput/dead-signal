/**
 * External encoders for the asset build: KTX-Software's `ktx create` (KTX2: Basis ETC1S/UASTC and
 * float HDR) and ffmpeg (audio). Argument builders are pure and unit-tested; the runners are thin.
 * `ktx create` replaces the deprecated `toktx` in the same KTX-Software package (MANUAL_SETUP M0.2).
 */
import { spawnSync } from 'node:child_process';
import { renameSync } from 'node:fs';
import type { AudioFormat, AudioPreset, KtxEncoding } from './presets.ts';
import { KTX_TUNING, LOUDNORM } from './presets.ts';

export type KtxJob = {
  readonly input: string;
  readonly output: string;
  /** `none` keeps the format uncompressed (HDR), supercompressed with zstd. */
  readonly encoding: KtxEncoding | 'none';
  /** A VkFormat without the prefix, e.g. `R8G8B8_SRGB`. */
  readonly format: string;
  /** Transfer function of the input data: colour is sRGB, data maps (normal, ORM, HDR) linear. */
  readonly transfer: 'srgb' | 'linear';
  readonly mipmaps: boolean;
  /** Tangent-space normals: renormalize after mip filtering and tune the encoder. */
  readonly normal?: boolean;
  /** Resample on load (HDRIs, which sharp can't read). */
  readonly scale?: number;
};

export function ktxArgs(job: KtxJob): string[] {
  const args = ['create', '--format', job.format, '--assign-tf', job.transfer];
  if (job.encoding === 'etc1s') {
    const t = KTX_TUNING.etc1s;
    args.push('--encode', 'basis-lz', '--clevel', String(t.clevel), '--qlevel', String(t.qlevel));
    if (job.normal) args.push('--normal-mode');
  } else if (job.encoding === 'uastc') {
    const t = KTX_TUNING.uastc;
    args.push('--encode', 'uastc', '--uastc-quality', String(t.quality));
    if (!job.normal) args.push('--uastc-rdo', '--uastc-rdo-l', String(t.colorRdoLambda));
    args.push('--zstd', String(t.zstdLevel));
  } else {
    args.push('--zstd', String(KTX_TUNING.hdr.zstdLevel));
  }
  if (job.normal) args.push('--normalize');
  if (job.scale !== undefined && job.scale !== 1) args.push('--scale', String(job.scale));
  if (job.mipmaps) args.push('--generate-mipmap');
  args.push(job.input, job.output);
  return args;
}

function run(cmd: string, args: readonly string[]): { stdout: string; stderr: string } {
  const r = spawnSync(cmd, args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.error) throw new Error(`${cmd} failed to start: ${r.error.message}`);
  if (r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} exited ${r.status}:\n${r.stderr || r.stdout}`);
  }
  return { stdout: r.stdout, stderr: r.stderr };
}

/** Encodes one KTX2 file; writes beside the output first so a crash never leaves half a file. */
export function ktxCreate(job: KtxJob): void {
  const tmp = `${job.output}.part.ktx2`;
  run('ktx', ktxArgs({ ...job, output: tmp }));
  renameSync(tmp, job.output);
}

/** The KTX2 header's base size and level count (KTX 2.0 spec §3: identifier, vkFormat, …). */
export function ktxInfo(bytes: Uint8Array): { width: number; height: number; levels: number } {
  if (bytes.length < 48) throw new Error('not a KTX2 file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return {
    width: view.getUint32(20, true),
    height: view.getUint32(24, true),
    levels: Math.max(1, view.getUint32(40, true)),
  };
}

/** Versions that change encoder output; part of every build cache key. */
export function toolVersions(): { ktx: string; ffmpeg: string } {
  const version = (cmd: string, args: string[]): string => {
    const r = spawnSync(cmd, args, { encoding: 'utf8' });
    return r.status === 0 ? (r.stdout.split('\n')[0]?.trim() ?? '?') : 'missing';
  };
  return { ktx: version('ktx', ['--version']), ffmpeg: version('ffmpeg', ['-version']) };
}

// --- audio ----------------------------------------------------------------------------------

export type Loudness = {
  readonly input_i: string;
  readonly input_tp: string;
  readonly input_lra: string;
  readonly input_thresh: string;
  readonly target_offset: string;
};

function loudnormFilter(preset: AudioPreset, measured?: Loudness): string {
  const parts = [
    `I=${preset.loudnessLufs}`,
    `TP=${LOUDNORM.truePeakDb}`,
    `LRA=${LOUDNORM.loudnessRange}`,
  ];
  if (measured === undefined) {
    parts.push('print_format=json');
  } else {
    parts.push(
      `measured_I=${measured.input_i}`,
      `measured_TP=${measured.input_tp}`,
      `measured_LRA=${measured.input_lra}`,
      `measured_thresh=${measured.input_thresh}`,
      `offset=${measured.target_offset}`,
      'linear=true',
      'print_format=none',
    );
  }
  return `loudnorm=${parts.join(':')}`;
}

/**
 * A sound shorter than loudness gating's 400 ms blocks measures −inf (P9.9a: every footstep). It
 * is measured again played this many extra times back to back, which gives its own loudness while
 * it sounds, then gained to the target without loudnorm (`shortSoundGainDb`).
 */
export const SHORT_SOUND_LOOPS = 15;

/** Pass 1: measure loudness (ffmpeg prints the JSON on stderr); `loops` replays the input. */
export function loudnessArgs(input: string, preset: AudioPreset, loops = 0): string[] {
  return [
    '-hide_banner',
    '-nostdin',
    ...(loops > 0 ? ['-stream_loop', String(loops)] : []),
    '-i',
    input,
    '-af',
    loudnormFilter(preset),
    '-f',
    'null',
    '-',
  ];
}

/** The last `{…}` block of loudnorm's pass-1 stderr. */
export function parseLoudness(stderr: string): Loudness {
  const start = stderr.lastIndexOf('{');
  const end = stderr.lastIndexOf('}');
  if (start < 0 || end < start) throw new Error('loudnorm printed no measurement');
  const json: unknown = JSON.parse(stderr.slice(start, end + 1));
  const keys = ['input_i', 'input_tp', 'input_lra', 'input_thresh', 'target_offset'] as const;
  if (typeof json !== 'object' || json === null) throw new Error('bad loudnorm output');
  const out: Record<string, string> = {};
  for (const k of keys) {
    const v: unknown = (json as Record<string, unknown>)[k]; // JSON object narrowed above
    if (typeof v !== 'string') throw new Error(`loudnorm output lacks ${k}`);
    out[k] = v;
  }
  return out as Loudness; // every key checked above
}

/** True when the measurement gated nothing (a sound under 400 ms, or silence). */
export function ungated(measured: Loudness): boolean {
  return !Number.isFinite(Number(measured.input_i));
}

/**
 * The gain for a short sound from its looped measurement: to the preset's loudness, but never
 * past the true-peak limit (a short transient's peak sits far above its loudness).
 */
export function shortSoundGainDb(looped: Loudness, preset: AudioPreset): number {
  if (ungated(looped)) throw new Error('the sound is silent');
  const toTarget = preset.loudnessLufs - Number(looped.input_i);
  const toPeak = LOUDNORM.truePeakDb - Number(looped.input_tp);
  return Math.min(toTarget, toPeak);
}

export const AUDIO_EXTENSIONS: Readonly<Record<AudioFormat, string>> = {
  'opus-webm': 'webm',
  'aac-m4a': 'm4a',
};

/**
 * Pass 2: normalize linearly to the preset loudness (loudnorm with the measured values, or a
 * plain gain for a short sound) and encode to the shipped format.
 */
export function encodeAudioArgs(
  input: string,
  output: string,
  preset: AudioPreset,
  format: AudioFormat,
  measured: Loudness | { readonly gainDb: number },
): string[] {
  const level =
    'gainDb' in measured
      ? `volume=${measured.gainDb.toFixed(2)}dB`
      : loudnormFilter(preset, measured);
  const codec =
    format === 'opus-webm'
      ? ['-c:a', 'libopus', '-b:a', `${preset.bitrateKbps}k`, '-f', 'webm']
      : ['-c:a', 'aac', '-b:a', `${preset.bitrateKbps}k`, '-movflags', '+faststart', '-f', 'mp4'];
  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-i',
    input,
    '-af',
    level,
    '-ar',
    String(LOUDNORM.sampleRateHz),
    '-ac',
    String(preset.channels),
    ...codec,
    // No metadata, no encoder version tags, no random segment UIDs: the same input gives the
    // same bytes on every rebuild.
    '-map_metadata',
    '-1',
    '-fflags',
    '+bitexact',
    '-flags:a',
    '+bitexact',
    output,
  ];
}

/** Arguments cutting [fromS, toS] of `input` to a 16-bit WAV (an entry's `trim`, P13.7). */
export function trimAudioArgs(input: string, output: string, fromS: number, toS: number): string[] {
  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-ss',
    fromS.toFixed(3),
    '-to',
    toS.toFixed(3),
    '-i',
    input,
    '-c:a',
    'pcm_s16le',
    '-map_metadata',
    '-1',
    '-fflags',
    '+bitexact',
    output,
  ];
}

/** Cuts [fromS, toS] of `input` to the WAV `output`. */
export function trimAudio(input: string, output: string, fromS: number, toS: number): void {
  run('ffmpeg', trimAudioArgs(input, output, fromS, toS));
}

export function encodeAudio(
  input: string,
  output: string,
  preset: AudioPreset,
  format: AudioFormat,
): void {
  const measured = parseLoudness(run('ffmpeg', loudnessArgs(input, preset)).stderr);
  const level = ungated(measured)
    ? {
        gainDb: shortSoundGainDb(
          parseLoudness(run('ffmpeg', loudnessArgs(input, preset, SHORT_SOUND_LOOPS)).stderr),
          preset,
        ),
      }
    : measured;
  const tmp = `${output}.part.${AUDIO_EXTENSIONS[format]}`;
  run('ffmpeg', encodeAudioArgs(input, tmp, preset, format, level));
  renameSync(tmp, output);
}
