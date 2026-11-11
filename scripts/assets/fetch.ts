/**
 * `pnpm assets:fetch [--only <id>[,<id>…]] [--force]`: downloads every manifest entry's source
 * files into `assets-src/<id>/` (ASSETS.md §1), and runs the Blender generators of
 * `source: blender` entries into the same place (P3.7).
 *
 * Idempotent: `assets/fetch.lock.json` records each entry's request key and every file's sha256.
 * When the key matches and the files on disk hash the same, the entry is skipped without any
 * network request, so a second run is a no-op. Provider checksums (Poly Haven md5) are verified on
 * download; an upstream file that changed since the lock was written is reported.
 */
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { unzipSync } from 'fflate';
import type { Http } from './http.ts';
import { createHttp, memoizeBytes } from './http.ts';
import { ASSETS_SRC, FETCH_LOCK_PATH, manualDir, REPO_ROOT, sourceDir } from './paths.ts';
import type { FilePlan } from './providers.ts';
import {
  ambientcgUrl,
  COMPOSE_INPUTS,
  planAmbientcg,
  planDirect,
  planFontsource,
  planPolyhaven,
  polyhavenFilesUrl,
  sourcePx,
} from './providers.ts';
import type { AssetEntry } from './schema.ts';
import { assetName } from './schema.ts';
import { loadManifest, manualSection, repoView } from './validate.ts';

/** Bump when the planners change what they download, so every entry is fetched again. */
const FETCH_VERSION = 1;

export type LockFile = {
  readonly path: string;
  readonly url: string;
  /** The zip member this file was extracted from. */
  readonly member?: string;
  readonly sha256: string;
  readonly bytes: number;
};
export type LockEntry = { readonly key: string; readonly files: readonly LockFile[] };
export type Lock = Record<string, LockEntry>;

/** Runs Blender generators (scripts/blender/run.sh); injectable for tests. */
export type BlenderRunner = {
  /** Blender's version line, or null when it isn't installed. */
  readonly version: () => string | null;
  readonly run: (script: string, out: string, args: readonly string[]) => void;
};

export function blenderRunner(repoRoot = REPO_ROOT): BlenderRunner {
  const harness = join(repoRoot, 'scripts', 'blender', 'run.sh');
  return {
    version: () => {
      const r = spawnSync(harness, ['--version'], { encoding: 'utf8' });
      return r.status === 0 ? r.stdout.trim() : null;
    },
    run: (script, out, args) => {
      const r = spawnSync(harness, [join(repoRoot, script), out, ...args], { encoding: 'utf8' });
      if (r.status !== 0) {
        throw new Error(`Blender ${script} exited ${r.status}:\n${r.stderr || r.stdout}`);
      }
    },
  };
}

export type FetchContext = {
  readonly http: Http;
  /** Generates `source: blender` entries; without it they count as missing unless on disk. */
  readonly blender?: BlenderRunner;
  /** Where `script` paths resolve (the repo root). */
  readonly repoRoot?: string;
  /** The `assets-src/` root. */
  readonly srcRoot: string;
  /** Mutated in place: fetched entries get their new record. */
  readonly lock: Lock;
  readonly manualSetup: string;
  readonly force?: boolean;
  readonly log?: (msg: string) => void;
};

export type FetchResult =
  | { readonly status: 'fetched'; readonly files: number; readonly bytes: number }
  | { readonly status: 'cached' }
  | { readonly status: 'skipped'; readonly reason: string }
  | { readonly status: 'missing'; readonly files: readonly string[]; readonly help: string };

export function sha256(data: Uint8Array): string {
  return createHash('sha256').update(data).digest('hex');
}

function md5(data: Uint8Array): string {
  return createHash('md5').update(data).digest('hex');
}

/** What decides the download: if any of it changes, the entry is fetched again. */
export function requestKey(e: AssetEntry): string {
  const request = {
    v: FETCH_VERSION,
    type: e.type,
    source: e.source,
    sourceId: e.sourceId ?? null,
    url: e.url ?? null,
    files: e.files ?? null,
    maps: e.type === 'texture' ? e.maps : null,
    px: sourcePx(e),
    // Only when set, so the entries from before `urls` keep their keys.
    ...(e.urls === undefined ? {} : { urls: e.urls }),
  };
  return sha256(new TextEncoder().encode(JSON.stringify(request))).slice(0, 16);
}

/** Every locked file exists under `dir` with the recorded hash. */
export function filesIntact(dir: string, files: readonly LockFile[]): boolean {
  return files.every((f) => {
    const path = join(dir, f.path);
    return existsSync(path) && sha256(readFileSync(path)) === f.sha256;
  });
}

async function planEntry(e: AssetEntry, http: Http): Promise<FilePlan[]> {
  switch (e.source) {
    case 'polyhaven':
      return planPolyhaven(e, await http.getJson(polyhavenFilesUrl(e)));
    case 'ambientcg':
      return planAmbientcg(e, await http.getJson(ambientcgUrl(e)));
    case 'fontsource':
      return planFontsource(e);
    default:
      return planDirect(e);
  }
}

function writeAtomic(path: string, data: Uint8Array): void {
  mkdirSync(dirname(path), { recursive: true });
  const tmp = `${path}.part`;
  writeFileSync(tmp, data);
  renameSync(tmp, path);
}

function checkManual(e: AssetEntry, ctx: FetchContext): FetchResult {
  const dir = manualDir(ctx.srcRoot, e.id);
  const missing = (e.manual?.files ?? []).filter((f) => !existsSync(join(dir, f)));
  if (missing.length === 0) return { status: 'cached' };
  const section = e.manual?.section ?? '?';
  const text = manualSection(ctx.manualSetup, section) ?? `(MANUAL_SETUP has no ${section})`;
  return {
    status: 'missing',
    files: missing.map((f) => join(dir, f)),
    help: `docs/MANUAL_SETUP.md ${section}:\n${text}`,
  };
}

/**
 * A `source: blender` entry: runs its generator into `assets-src/<id>/<name>.glb`, keyed by the
 * script's hash, its args and the Blender version, so an unchanged generator is a no-op.
 */
function generateBlender(e: AssetEntry, ctx: FetchContext): FetchResult {
  const dir = sourceDir(ctx.srcRoot, e.id);
  const name = `${assetName(e.id)}.glb`;
  const previous = ctx.lock[e.id];
  const version = ctx.blender?.version() ?? null;
  if (ctx.blender === undefined || version === null) {
    // Without Blender, a source generated earlier still builds.
    if (previous !== undefined && filesIntact(dir, previous.files)) return { status: 'cached' };
    const text = manualSection(ctx.manualSetup, 'M0.3') ?? '(MANUAL_SETUP has no M0.3)';
    return {
      status: 'missing',
      files: [join(dir, name)],
      help: `docs/MANUAL_SETUP.md M0.3:\n${text}`,
    };
  }
  const script = e.script ?? '';
  const args = e.args ?? [];
  const key = scriptKey(e, ctx, version);
  if (!ctx.force && previous?.key === key && filesIntact(dir, previous.files)) {
    return { status: 'cached' };
  }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const out = join(dir, name);
  ctx.log?.(`  blender ${script} ${args.join(' ')}`);
  ctx.blender.run(script, out, args);
  const data = readFileSync(out);
  const file = { path: name, url: `blender:${script}`, sha256: sha256(data), bytes: data.length };
  ctx.lock[e.id] = { key, files: [file] };
  return { status: 'fetched', files: 1, bytes: data.length };
}

/** A script's hash, its args and the Blender version (and the downloads' key when composing). */
function scriptKey(e: AssetEntry, ctx: FetchContext, version: string): string {
  const scriptHash = sha256(readFileSync(join(ctx.repoRoot ?? REPO_ROOT, e.script ?? '')));
  const args = e.args ?? [];
  const inputs = e.source === 'blender' ? {} : { inputs: requestKey(e) };
  const request = JSON.stringify({ v: FETCH_VERSION, scriptHash, args, version, ...inputs });
  return sha256(new TextEncoder().encode(request)).slice(0, 16);
}

/** Downloads (and unzips) the planned files into `dir`, checking provider checksums. */
async function download(
  e: AssetEntry,
  plans: readonly FilePlan[],
  dir: string,
  ctx: FetchContext,
): Promise<LockFile[]> {
  const files: LockFile[] = [];
  for (const plan of plans) {
    ctx.log?.(`  GET ${plan.url}`);
    const data = await ctx.http.getBytes(plan.url);
    if (plan.md5 !== undefined && md5(data) !== plan.md5) {
      throw new Error(
        `${e.id}: checksum mismatch for ${plan.url} (md5 ${md5(data)} ≠ ${plan.md5})`,
      );
    }
    if (plan.unzip === undefined) {
      writeAtomic(join(dir, plan.path), data);
      files.push({ path: plan.path, url: plan.url, sha256: sha256(data), bytes: data.length });
      continue;
    }
    const pick = plan.unzip.pick;
    const members = unzipSync(data, { filter: (f) => pick(f.name) !== undefined });
    const picked = Object.entries(members).sort(([a], [b]) => a.localeCompare(b));
    if (picked.length === 0) throw new Error(`${e.id}: nothing to keep in ${plan.url}`);
    for (const [member, bytes] of picked) {
      const local = pick(member) ?? member;
      writeAtomic(join(dir, local), bytes);
      files.push({
        path: local,
        url: plan.url,
        member,
        sha256: sha256(bytes),
        bytes: bytes.length,
      });
    }
  }
  return files.sort((a, b) => a.path.localeCompare(b.path));
}

/** Logs every file whose bytes differ from the lock's (it changed upstream). */
function reportChanged(
  e: AssetEntry,
  files: readonly LockFile[],
  previous: LockEntry | undefined,
  ctx: FetchContext,
): void {
  for (const f of files) {
    const old = previous?.files.find((p) => p.path === f.path);
    if (old !== undefined && old.sha256 !== f.sha256) {
      ctx.log?.(`  ⚠ ${e.id}/${f.path} changed upstream since the lock was written`);
    }
  }
}

/**
 * A downloaded model with a `script` (P13.5): its downloads land in `in/`, then the script runs
 * with `--in <dir>` and writes `<name>.glb` beside them (the file the build reads). Keyed like a
 * generator (the script's hash, its args, the Blender version) plus the downloads' request; the
 * lock records the inputs and the composed glb. Without Blender, a source composed earlier still
 * builds.
 */
async function composeEntry(e: AssetEntry, ctx: FetchContext): Promise<FetchResult> {
  const dir = sourceDir(ctx.srcRoot, e.id);
  const name = `${assetName(e.id)}.glb`;
  const previous = ctx.lock[e.id];
  const version = ctx.blender?.version() ?? null;
  if (ctx.blender === undefined || version === null) {
    if (previous !== undefined && filesIntact(dir, previous.files)) return { status: 'cached' };
    const text = manualSection(ctx.manualSetup, 'M0.3') ?? '(MANUAL_SETUP has no M0.3)';
    return {
      status: 'missing',
      files: [join(dir, name)],
      help: `docs/MANUAL_SETUP.md M0.3:\n${text}`,
    };
  }
  const key = scriptKey(e, ctx, version);
  if (!ctx.force && previous?.key === key && filesIntact(dir, previous.files)) {
    return { status: 'cached' };
  }
  const plans = await planEntry(e, ctx.http);
  rmSync(dir, { recursive: true, force: true });
  const inputs = await download(e, plans, dir, ctx);
  reportChanged(e, inputs, previous, ctx);
  const script = e.script ?? '';
  const args = ['--in', join(dir, COMPOSE_INPUTS), ...(e.args ?? [])];
  ctx.log?.(`  blender ${script} ${args.join(' ')}`);
  const out = join(dir, name);
  ctx.blender.run(script, out, args);
  const data = readFileSync(out);
  const glb = { path: name, url: `blender:${script}`, sha256: sha256(data), bytes: data.length };
  const files = [...inputs, glb].sort((a, b) => a.path.localeCompare(b.path));
  ctx.lock[e.id] = { key, files };
  return { status: 'fetched', files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0) };
}

/** Fetches one entry (or confirms it's already on disk); Blender entries are generated here. */
export async function fetchEntry(e: AssetEntry, ctx: FetchContext): Promise<FetchResult> {
  if (e.source === 'procedural' || e.source === 'elevenlabs') {
    return {
      status: 'skipped',
      reason: `${e.source}: generated by the build, nothing to download`,
    };
  }
  if (e.source === 'manual') return checkManual(e, ctx);
  if (e.source === 'blender') return generateBlender(e, ctx);
  if (e.script !== undefined) return composeEntry(e, ctx);

  const dir = sourceDir(ctx.srcRoot, e.id);
  const key = requestKey(e);
  const previous = ctx.lock[e.id];
  if (!ctx.force && previous?.key === key && filesIntact(dir, previous.files)) {
    return { status: 'cached' };
  }

  const plans = await planEntry(e, ctx.http);
  rmSync(dir, { recursive: true, force: true });
  const files = await download(e, plans, dir, ctx);
  reportChanged(e, files, previous, ctx);
  ctx.lock[e.id] = { key, files };
  return { status: 'fetched', files: files.length, bytes: files.reduce((n, f) => n + f.bytes, 0) };
}

export function readLock(path = FETCH_LOCK_PATH): Lock {
  if (!existsSync(path)) return {};
  return JSON.parse(readFileSync(path, 'utf8')) as Lock; // our own file; written below
}

export function writeLock(lock: Lock, path = FETCH_LOCK_PATH): void {
  const sorted = Object.fromEntries(Object.entries(lock).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(path, `${JSON.stringify(sorted, null, 2)}\n`);
}

export type CliArgs = { readonly only?: readonly string[]; readonly force: boolean };

export function parseArgs(argv: readonly string[]): CliArgs {
  let only: string[] | undefined;
  let force = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--force') force = true;
    else if (a === '--only') only = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (a?.startsWith('--only=')) only = a.slice(7).split(',').filter(Boolean);
    else throw new Error(`unknown argument ${a}`);
  }
  if (only !== undefined && only.length === 0) throw new Error('--only needs at least one id');
  return only === undefined ? { force } : { only, force };
}

/** Narrows the manifest to `--only` ids, failing on unknown ones. */
export function selectEntries(all: readonly AssetEntry[], only?: readonly string[]): AssetEntry[] {
  if (only === undefined) return [...all];
  const unknown = only.filter((id) => !all.some((e) => e.id === id));
  if (unknown.length > 0) throw new Error(`not in the manifest: ${unknown.join(', ')}`);
  return all.filter((e) => only.includes(e.id));
}

const mb = (bytes: number): string => `${(bytes / 1024 / 1024).toFixed(1)} MB`;

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));
  const entries = selectEntries(loadManifest().assets, args.only);
  const lock = readLock();
  const ctx: FetchContext = {
    http: memoizeBytes(createHttp({ log: console.log })),
    blender: blenderRunner(),
    srcRoot: ASSETS_SRC,
    lock,
    manualSetup: repoView().manualSetup,
    force: args.force,
    log: console.log,
  };
  const tally = { fetched: 0, cached: 0, skipped: 0, missing: 0, failed: 0, bytes: 0 };
  for (const e of entries) {
    try {
      const r = await fetchEntry(e, ctx);
      tally[r.status]++;
      if (r.status === 'fetched') {
        tally.bytes += r.bytes;
        writeLock(lock); // after each entry, so an interrupted run keeps its progress
        console.log(`✔ ${e.id}: ${r.files} file(s), ${mb(r.bytes)}`);
      } else if (r.status === 'cached') {
        console.log(`· ${e.id}: up to date`);
      } else if (r.status === 'skipped') {
        console.log(`- ${e.id}: ${r.reason}`);
      } else {
        console.log(`✖ ${e.id}: missing ${r.files.join(', ')}\n${r.help}\n`);
      }
    } catch (err) {
      tally.failed++;
      console.error(`✖ ${e.id}: ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(
    `\n${tally.fetched} fetched (${mb(tally.bytes)}), ${tally.cached} up to date, ` +
      `${tally.skipped} skipped, ${tally.missing} missing manual, ${tally.failed} failed.`,
  );
  if (tally.failed > 0 || tally.missing > 0) process.exitCode = 1;
}

if (import.meta.main) await main();
