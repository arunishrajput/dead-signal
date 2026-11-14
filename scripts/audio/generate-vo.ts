/**
 * `pnpm vo:generate [--only line:a,line:b] [--dry-run] [--force] [--env-file <path>] [--audition]`:
 * voice lines from the script (`src/content/audio/script/`) through ElevenLabs Eleven v4, with the
 * casting table's voice and settings (ADR-0009), into `assets-src/vo/<slug>.mp3` (gitignored).
 * `pnpm vo:process` then trims them and hands them to the asset build.
 *
 * - **Cache:** `assets/vo-cache.json` (committed) keys every take by a hash of its text, voice,
 *   settings and model; an unchanged line is skipped without a request, so a re-run spends nothing.
 * - **Dry run:** prints each line's character cost, the total and the account's remaining quota
 *   (`GET /v1/user/subscription`). A real run refuses when the quota doesn't cover the run or the
 *   plan isn't paid up.
 * - **Owner recordings:** a file the owner drops at `assets-src/vo/<slug>.(wav|mp3|ogg|flac)` takes
 *   the line's place and is never overwritten.
 * - **Auditions** (`--audition`): one clip per speaker into `assets-src/vo/auditions/` for the
 *   casting approval (MANUAL_SETUP M15.1); never shipped, not cached.
 * - **The key** is `ELEVENLABS_API_KEY` in `--env-file` (default: `.env.local` at the repo root),
 *   read only when a request is needed, and never printed (vo-api.ts).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { ScriptLine } from '../../src/content/schemas/voice-script.schema.ts';
import { lineSlug, ttsText } from '../../src/content/schemas/voice-script.schema.ts';
import { ASSETS_SRC, REPO_ROOT } from '../assets/paths.ts';
import type { ElevenLabs, Subscription } from './vo-api.ts';
import { createElevenLabs, loadApiKey } from './vo-api.ts';
import type { VoiceData } from './vo-load.ts';
import { loadVoiceData } from './vo-load.ts';
import type { CliArgs, PlannedLine, RawFiles, VoCache } from './vo-plan.ts';
import {
  AUDITION_LINES,
  checkQuota,
  emptyCache,
  formatPlan,
  formatQuota,
  LANGUAGE,
  lineCost,
  lineSeed,
  OUTPUT_FORMAT,
  OWNER_EXTENSIONS,
  parseCliArgs,
  planLine,
  renderCache,
  selectLines,
  summarize,
} from './vo-plan.ts';

export const VO_SRC = join(ASSETS_SRC, 'vo');
export const VO_CACHE_PATH = join(REPO_ROOT, 'assets', 'vo-cache.json');
const AUDITIONS = join(VO_SRC, 'auditions');

const sha256 = (data: Uint8Array): string => createHash('sha256').update(data).digest('hex');
const n = (x: number): string => x.toLocaleString('en-US');

export function readCache(path = VO_CACHE_PATH): VoCache {
  if (!existsSync(path)) return emptyCache();
  return JSON.parse(readFileSync(path, 'utf8')) as VoCache; // our own file, written by renderCache
}

/** The raw files at a line's path, by name, with their hashes. */
export function rawFiles(slug: string, dir = VO_SRC): RawFiles {
  const found: Record<string, string> = {};
  for (const ext of OWNER_EXTENSIONS) {
    const name = `${slug}.${ext}`;
    const path = join(dir, name);
    if (existsSync(path)) found[name] = sha256(readFileSync(path));
  }
  return found;
}

function writeAtomic(path: string, data: Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(`${path}.part`, data);
  renameSync(`${path}.part`, path);
}

/** One take from ElevenLabs with the line's cast voice. */
async function take(api: ElevenLabs, line: ScriptLine, data: VoiceData): Promise<Uint8Array> {
  const cast = data.voices[line.speaker];
  const s = cast.settings;
  const audio = await api.textToSpeech({
    voiceId: cast.voiceId,
    modelId: cast.model,
    text: ttsText(line),
    languageCode: LANGUAGE,
    seed: lineSeed(line.id),
    outputFormat: OUTPUT_FORMAT,
    settings: {
      stability: s.stability,
      similarity_boost: s.similarityBoost,
      style: s.style,
      use_speaker_boost: s.speakerBoost,
    },
  });
  if (audio.length < 1024) throw new Error(`${line.id}: ElevenLabs sent ${audio.length} bytes`);
  return audio;
}

/** Fetches the quota, prints it and the verdict; returns whether a real run may go ahead. */
async function quota(api: ElevenLabs, chars: number, dryRun: boolean): Promise<boolean> {
  const sub: Subscription = await api.subscription();
  const check = checkQuota(chars, sub);
  for (const line of formatQuota(sub, check)) console.log(line);
  if (check.ok) {
    console.log(
      dryRun
        ? `Dry run: nothing generated. A real run would spend ${n(chars)} characters.`
        : `Spending ${n(chars)} characters.`,
    );
    return true;
  }
  const verdict = dryRun ? 'Dry run: nothing generated. A real run would be refused' : 'Refused';
  console.log(`${verdict}: ${check.problems.join('; ')}.`);
  return false;
}

async function generateLines(args: CliArgs, data: VoiceData, envFile: string): Promise<void> {
  const lines = selectLines(data.script, args.only);
  const cache = readCache();
  const plan: PlannedLine[] = lines.map((l) =>
    planLine(l, data.voices[l.speaker], cache.lines[l.id], rawFiles(lineSlug(l.id)), args.force),
  );
  for (const line of formatPlan(plan, data.script.length)) console.log(line);
  const { chars, generate } = summarize(plan);
  if (generate === 0 && !args.dryRun) {
    console.log('Nothing to generate: 0 characters spent.');
    return;
  }
  const api = createElevenLabs(loadApiKey(envFile));
  const go = await quota(api, chars, args.dryRun);
  if (args.dryRun) return;
  if (!go) {
    process.exitCode = 1;
    return;
  }
  const before = (await api.subscription()).characterCount;
  for (const p of plan.filter((x) => x.status === 'generate')) {
    const line = lines.find((l) => l.id === p.id);
    if (line === undefined) continue;
    const audio = await take(api, line, data);
    const file = `${p.slug}.mp3`;
    writeAtomic(join(VO_SRC, file), audio);
    const cast = data.voices[line.speaker];
    cache.lines[p.id] = {
      hash: p.hash,
      file,
      sha256: sha256(audio),
      chars: lineCost(line),
      voiceId: cast.voiceId,
      model: cast.model,
    };
    // After every take, so an interrupted run keeps what it paid for.
    writeFileSync(VO_CACHE_PATH, renderCache(cache));
    console.log(`✔ ${p.id} → assets-src/vo/${file} (${n(audio.length)} bytes)`);
  }
  const spent = (await api.subscription()).characterCount - before;
  console.log(`Generated ${n(generate)} line(s); the account counted ${n(spent)} characters.`);
}

/** One clip per speaker for the casting approval, never shipped (MANUAL_SETUP M15.1). */
async function generateAuditions(args: CliArgs, data: VoiceData, envFile: string): Promise<void> {
  if (args.only !== undefined) throw new Error('--audition takes no --only');
  const todo = Object.entries(AUDITION_LINES).flatMap(([speaker, id]) => {
    const line = data.script.find((l) => l.id === id);
    if (line === undefined) throw new Error(`audition line ${id} is not in the script`);
    const file = join(AUDITIONS, `${speaker}.mp3`);
    return args.force || !existsSync(file) ? [{ speaker, line, file }] : [];
  });
  const chars = todo.reduce((sum, t) => sum + lineCost(t.line), 0);
  for (const t of todo) {
    const voice = data.voices[t.line.speaker].voiceName;
    console.log(
      `  audition ${t.speaker.padEnd(12)} ${t.line.id} (${voice}): ${lineCost(t.line)} chars`,
    );
  }
  console.log(`Auditions to generate: ${todo.length}, ${n(chars)} characters.`);
  if (todo.length === 0) return;
  const api = createElevenLabs(loadApiKey(envFile));
  const go = await quota(api, chars, args.dryRun);
  if (args.dryRun) return;
  if (!go) {
    process.exitCode = 1;
    return;
  }
  for (const t of todo) {
    writeAtomic(t.file, await take(api, t.line, data));
    console.log(`✔ audition ${t.speaker} → assets-src/vo/auditions/${t.speaker}.mp3`);
  }
}

async function main(): Promise<void> {
  const args = parseCliArgs(process.argv.slice(2));
  const envFile = args.envFile ?? join(REPO_ROOT, '.env.local');
  const data = await loadVoiceData();
  if (args.audition) await generateAuditions(args, data, envFile);
  else await generateLines(args, data, envFile);
}

if (import.meta.main) {
  try {
    await main();
  } catch (err) {
    console.error(`✖ ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}
