/**
 * `pnpm vo:process [--only line:a,line:b] [--force] [--no-build]`: turns raw voice takes into
 * shipped recordings (P15.8, ADR-0009). For each line with a raw file in `assets-src/vo/` (an owner
 * recording first, else the take `pnpm vo:generate` made):
 *
 * 1. ffmpeg trims the leading and trailing silence, keeping a breath, to a mono 48 kHz WAV at
 *    `assets-src/vo/<slug>/<slug>.wav`: the source folder the asset build reads for `vo/<slug>`.
 * 2. The line's manifest entry is written (`source: elevenlabs`, its credits per ADR-0009).
 * 3. `pnpm assets:build --only vo/…` levels it to the `vo` preset's −16 LUFS (ASSETS §4) and
 *    encodes Opus/WebM into `public/assets/audio/vo/<slug>.webm`, the registry and the credits.
 *
 * No baked radio variant: the game's AM chain is live DSP. Every step is deterministic and skips
 * what's unchanged, so a run with nothing new changes no file.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { lineSlug } from '../../src/content/schemas/voice-script.schema.ts';
import { MANIFEST_PATH, REPO_ROOT } from '../assets/paths.ts';
import { parseManifest } from '../assets/schema.ts';
import { rawFiles, readCache, VO_SRC } from './generate-vo.ts';
import { loadVoiceData } from './vo-load.ts';
import { selectLines } from './vo-plan.ts';
import type { VoManifestEntry } from './vo-process.ts';
import {
  manifestEntry,
  parseProcessArgs,
  pickRaw,
  trimArgs,
  upsertManifestText,
  voAssetId,
} from './vo-process.ts';

/** 0.1 s of 48 kHz 16-bit mono after the WAV header: anything shorter is a failed trim. */
const MIN_WAV_BYTES = 44 + 48_000 * 2 * 0.1;

/** Trims one raw file into the build's source folder; true when the WAV's bytes changed. */
function trim(input: string, output: string): boolean {
  mkdirSync(join(output, '..'), { recursive: true });
  const tmp = `${output}.part.wav`;
  const r = spawnSync('ffmpeg', trimArgs(input, tmp), { encoding: 'utf8' });
  if (r.error) throw new Error(`ffmpeg failed to start: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`ffmpeg exited ${r.status} on ${input}:\n${r.stderr}`);
  const bytes = readFileSync(tmp);
  if (bytes.length < MIN_WAV_BYTES) {
    rmSync(tmp);
    throw new Error(`${input}: under 0.1 s of sound after trimming silence`);
  }
  if (existsSync(output) && readFileSync(output).equals(bytes)) {
    rmSync(tmp);
    return false;
  }
  renameSync(tmp, output);
  return true;
}

async function main(): Promise<void> {
  const args = parseProcessArgs(process.argv.slice(2));
  const data = await loadVoiceData();
  const lines = selectLines(data.script, args.only);
  const cache = readCache();
  const entries: VoManifestEntry[] = [];
  let missing = 0;
  for (const line of lines) {
    const slug = lineSlug(line.id);
    const pick = pickRaw(rawFiles(slug), cache.lines[line.id]);
    if (pick === undefined) {
      missing++;
      if (args.only !== undefined) console.log(`- ${line.id}: no raw take (run pnpm vo:generate)`);
      continue;
    }
    const changed = trim(join(VO_SRC, pick.file), join(VO_SRC, slug, `${slug}.wav`));
    const from = pick.owner ? `owner recording ${pick.file}` : pick.file;
    console.log(`${changed ? '✔' : '·'} ${line.id}: ${from} → assets-src/vo/${slug}/${slug}.wav`);
    entries.push(manifestEntry(line, data.voices[line.speaker], pick.owner));
  }
  if (entries.length === 0) {
    console.log(`Nothing to process (${missing} line(s) without a raw take).`);
    return;
  }

  const text = readFileSync(MANIFEST_PATH, 'utf8');
  const next = upsertManifestText(text, entries);
  if (next !== text) {
    parseManifest(JSON.parse(next)); // throws, listing every issue, before anything is written
    writeFileSync(MANIFEST_PATH, next);
    console.log(`Manifest: ${entries.length} voice line entr(ies) written.`);
  }
  if (!args.build) return;
  const ids = entries.map((e) => voAssetId(e.sourceId));
  const build = spawnSync(
    process.execPath,
    ['scripts/assets/build.ts', '--only', ids.join(','), ...(args.force ? ['--force'] : [])],
    { cwd: REPO_ROOT, stdio: 'inherit' },
  );
  if (build.status !== 0) process.exitCode = build.status ?? 1;
}

if (import.meta.main) {
  try {
    await main();
  } catch (err) {
    console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
