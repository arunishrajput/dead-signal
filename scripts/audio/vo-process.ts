/**
 * process-vo's pure core (P15.8): which raw file a line uses, the ffmpeg trim, and the manifest
 * entry that hands the line to the asset build. No files and no processes here.
 *
 * Loudness and encoding are the asset build's (`vo` preset, ASSETS §4: two-pass loudnorm to
 * −16 LUFS, −1.5 dBTP, mono Opus in WebM), so voice lines level like every other sound. There is no
 * baked radio variant: the game's AM chain is live DSP (GDD §12).
 */
import type { ScriptLine, VoiceCast } from '../../src/content/schemas/voice-script.schema.ts';
import { lineSlug } from '../../src/content/schemas/voice-script.schema.ts';
import { SPEAKER_NAMES } from './vo-doc.ts';
import type { RawFiles, VoCacheEntry } from './vo-plan.ts';

/** Silence trimming: the level that counts as silence, and how much of it to keep at each end. */
export const VO_TRIM = { thresholdDb: -50, leadS: 0.08, tailS: 0.25 } as const;

/** The recording's asset id: `line:<slug>` → `vo/<slug>` (the manifest schema checks it). */
export function voAssetId(lineId: string): string {
  return `vo/${lineSlug(lineId)}`;
}

/**
 * The preload group (ARCHITECTURE §18): the pipeline's samples are `dev` (viewer only); story lines
 * are `world-core` (~250 short Opus files, a few MB of the 60 MB initial budget, ASSETS §5).
 */
export function voGroup(lineId: string): 'dev' | 'world-core' {
  return lineId.startsWith('line:sample-') ? 'dev' : 'world-core';
}

/** The raw file a line is made from: an owner recording if there is one, else our take. */
export function pickRaw(
  raw: RawFiles,
  cached: VoCacheEntry | undefined,
): { readonly file: string; readonly owner: boolean } | undefined {
  const ours = cached !== undefined && raw[cached.file] === cached.sha256 ? cached.file : undefined;
  const owner = Object.keys(raw)
    .sort()
    .find((f) => f !== ours);
  if (owner !== undefined) return { file: owner, owner: true };
  return ours === undefined ? undefined : { file: ours, owner: false };
}

/**
 * ffmpeg: trim leading and trailing silence (keeping a breath at each end), mono 48 kHz 16-bit
 * WAV, no metadata, bit-exact, so the same take always gives the same bytes and the build's cache
 * holds.
 */
export function trimArgs(input: string, output: string): string[] {
  const t = VO_TRIM;
  const edge = (keepS: number): string =>
    `silenceremove=start_periods=1:start_threshold=${t.thresholdDb}dB:start_silence=${keepS}`;
  return [
    '-hide_banner',
    '-nostdin',
    '-y',
    '-i',
    input,
    '-af',
    `${edge(t.leadS)},areverse,${edge(t.tailS)},areverse`,
    '-ac',
    '1',
    '-ar',
    '48000',
    '-c:a',
    'pcm_s16le',
    '-map_metadata',
    '-1',
    '-fflags',
    '+bitexact',
    '-flags:a',
    '+bitexact',
    output,
  ];
}

export type VoManifestEntry = {
  readonly id: string;
  readonly type: 'audio';
  readonly title: string;
  readonly source: 'elevenlabs';
  readonly sourceId: string;
  readonly sourceUrl: string;
  readonly license: 'ElevenLabs' | 'Own';
  readonly author: string;
  readonly attribution: string;
  readonly preset: 'vo';
  readonly group: string;
  readonly notes: string;
};

const TITLE_MAX = 72;

/** A line's manifest entry (ASSETS §3; the license note per ADR-0009). */
export function manifestEntry(line: ScriptLine, cast: VoiceCast, owner: boolean): VoManifestEntry {
  const quote = line.en.length > TITLE_MAX ? `${line.en.slice(0, TITLE_MAX - 1)}…` : line.en;
  const voice = `voice “${cast.voiceName}” from the ElevenLabs Voice Library`;
  return {
    id: voAssetId(line.id),
    type: 'audio',
    title: `${SPEAKER_NAMES[line.speaker]}: “${quote}”`,
    source: 'elevenlabs',
    sourceId: line.id,
    sourceUrl: 'https://elevenlabs.io',
    license: owner ? 'Own' : 'ElevenLabs',
    author: owner ? 'Recorded by the owner' : `ElevenLabs Eleven v4, ${voice}`,
    attribution: owner
      ? 'Voice line recorded by the owner (Dead Signal)'
      : `Voice line generated with ElevenLabs Eleven v4 (${voice}), under the commercial licence of a paid ElevenLabs plan`,
    preset: 'vo',
    group: voGroup(line.id),
    notes: `${line.use} (docs/VOICE_SCRIPT.md)`,
  };
}

/** An entry as the manifest writes it: two-space JSON, indented into the `assets` array. */
function renderEntry(e: VoManifestEntry): string {
  return JSON.stringify(e, null, 2)
    .split('\n')
    .map((l) => `    ${l}`)
    .join('\n');
}

/**
 * Inserts or replaces voice-line entries in the manifest's text and leaves every other byte alone
 * (a JSON round trip would reflow the hand-formatted entries). New entries go at the end.
 */
export function upsertManifestText(text: string, entries: readonly VoManifestEntry[]): string {
  let out = text;
  for (const e of entries) {
    const marker = `\n    {\n      "id": ${JSON.stringify(e.id)},\n`;
    const at = out.indexOf(marker);
    if (at >= 0) {
      const end = out.indexOf('\n    }', at + marker.length);
      if (end < 0) throw new Error(`manifest: ${e.id} has no closing brace`);
      out = `${out.slice(0, at + 1)}${renderEntry(e)}${out.slice(end + '\n    }'.length)}`;
      continue;
    }
    const close = out.lastIndexOf('\n  ]\n}');
    if (close < 0) throw new Error('manifest: no closing "]" of the assets array');
    const empty = /\[\s*$/.test(out.slice(0, close));
    out = `${out.slice(0, close)}${empty ? '' : ','}\n${renderEntry(e)}${out.slice(close)}`;
  }
  return out;
}

export type ProcessArgs = {
  readonly only?: readonly string[];
  readonly force: boolean;
  readonly build: boolean;
};

export function parseProcessArgs(argv: readonly string[]): ProcessArgs {
  let only: string[] | undefined;
  let force = false;
  let build = true;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--force') force = true;
    else if (a === '--no-build') build = false;
    else if (a === '--only') only = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (a.startsWith('--only=')) only = a.slice(7).split(',').filter(Boolean);
    else throw new Error(`unknown argument ${a}`);
  }
  if (only !== undefined && only.length === 0) throw new Error('--only needs at least one line id');
  return only === undefined ? { force, build } : { only, force, build };
}
