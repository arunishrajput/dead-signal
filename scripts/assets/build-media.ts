/**
 * HDRIs → `public/assets/hdri/<name>.ktx2` (RGBA16F + zstd, PMREM-ready) and audio →
 * `public/assets/audio/<category>/<name>.<ext>` (two-pass loudness normalization, ASSETS §4).
 */
import { readdirSync, readFileSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { estimateGpuBytes } from './budgets.ts';
import { AUDIO_FORMAT, AUDIO_PRESETS, HDRI_PRESETS, KTX_TUNING } from './presets.ts';
import type { AssetEntry } from './schema.ts';
import { encodeAudio, ktxCreate, ktxInfo, trimAudio } from './tools.ts';

type HdriEntry = Extract<AssetEntry, { type: 'hdri' }>;
type AudioEntry = Extract<AssetEntry, { type: 'audio' }>;

export type HdriOutput = {
  readonly widthPx: number;
  readonly heightPx: number;
  readonly gpuBytes: number;
};

/** RGBA16F is 8 bytes per pixel; PMREM builds its own mips, so the file has none. */
const HDR_BYTES_PER_PIXEL = 8;

export function buildHdri(e: HdriEntry, srcDir: string, output: string): HdriOutput {
  const input = join(srcDir, 'hdri.exr');
  const encode = (scale?: number): HdriOutput => {
    ktxCreate({
      input,
      output,
      encoding: 'none',
      format: KTX_TUNING.hdr.format,
      transfer: 'linear',
      mipmaps: false,
      ...(scale === undefined ? {} : { scale }),
    });
    const { width, height } = ktxInfo(readFileSync(output));
    return {
      widthPx: width,
      heightPx: height,
      gpuBytes: estimateGpuBytes(width, height, HDR_BYTES_PER_PIXEL, false),
    };
  };
  const first = encode();
  const target = HDRI_PRESETS[e.preset].widthPx;
  // sharp can't read EXR, so the size is known only after a first encode; a larger source is
  // encoded again with ktx's own resampler.
  return first.widthPx > target ? encode(target / first.widthPx) : first;
}

const AUDIO_INPUT = /\.(wav|flac|ogg|oga|mp3|aiff?|m4a|webm|opus)$/i;

/** The one audio file anywhere under the source folder (zips keep their inner paths). */
export function findAudio(dir: string): string {
  const found = readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && AUDIO_INPUT.test(f.name))
    .map((f) => join(f.parentPath, f.name))
    .sort();
  if (found.length !== 1 || found[0] === undefined) {
    const names = found.map((f) => relative(dir, f)).join(', ');
    throw new Error(`${dir}: expected exactly one audio file, found ${found.length} (${names})`);
  }
  return found[0];
}

export function buildAudio(e: AudioEntry, srcDir: string, output: string): void {
  const source = findAudio(srcDir);
  if (!e.trim) {
    encodeAudio(source, output, AUDIO_PRESETS[e.preset], AUDIO_FORMAT);
    return;
  }
  // One part of a longer recording (P13.7: one scream of four): cut first, then level and encode.
  const cut = `${output}.trim.wav`;
  try {
    trimAudio(source, cut, e.trim.fromS, e.trim.toS);
    encodeAudio(cut, output, AUDIO_PRESETS[e.preset], AUDIO_FORMAT);
  } finally {
    rmSync(cut, { force: true });
  }
}
