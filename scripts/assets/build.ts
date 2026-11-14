/**
 * `pnpm assets:build [--only <id>[,<id>…]] [--force]`: `assets-src/` → optimized
 * `public/assets/**`, `src/generated/assets.ts` and `public/credits.json`, then a size report and
 * the budget checks (ASSETS.md §1, §4, §5). The KTX2 transcoder isn't copied: three's KTX2Loader
 * references it with `new URL(…, import.meta.url)`, so Vite ships it with the code.
 *
 * Deterministic: the same inputs give byte-identical outputs (every encoder runs bit-exact; the
 * generated files are sorted and carry no timestamps). A local cache (`assets-src/.build-cache.json`)
 * skips entries whose inputs, preset, encoder settings and tool versions are unchanged and whose
 * outputs still hash the same; `--force` rebuilds everything.
 */
import { createHash } from 'node:crypto';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import type { NodeIO } from '@gltf-transform/core';
import type { BuildRecord, OutputFile } from './budgets.ts';
import { checkBudgets, estimateGpuBytes, formatReport } from './budgets.ts';
import { buildAudio, buildHdri } from './build-media.ts';
import { buildModel, createIO } from './build-model.ts';
import { buildTexture } from './build-texture.ts';
import { parseArgs, selectEntries } from './fetch.ts';
import { outputPaths, renderCredits, renderRegistry } from './outputs.ts';
import { ASSETS_SRC, manualDir, REPO_ROOT, sourceDir } from './paths.ts';
import {
  AUDIO_FORMAT,
  AUDIO_PRESETS,
  HDRI_PRESETS,
  KTX_TUNING,
  LOUDNORM,
  MODEL_PRESETS,
  TEXTURE_PRESETS,
} from './presets.ts';
import { fontRanges } from './providers.ts';
import type { AssetEntry } from './schema.ts';
import { AUDIO_EXTENSIONS, toolVersions } from './tools.ts';
import { loadManifest } from './validate.ts';

/** Bump when a builder's output changes for the same inputs, to invalidate every cache entry. */
const BUILD_VERSION = 1;

const PUBLIC = join(REPO_ROOT, 'public');
const OUTPUT_DIRS = ['textures', 'models', 'hdri', 'audio', 'fonts'].map((d) =>
  join(PUBLIC, 'assets', d),
);
const REGISTRY_PATH = join(REPO_ROOT, 'src', 'generated', 'assets.ts');
const CREDITS_PATH = join(PUBLIC, 'credits.json');
const CACHE_PATH = join(ASSETS_SRC, '.build-cache.json');

type Cache = Record<string, { readonly key: string; readonly record: BuildRecord }>;

const sha256 = (data: Uint8Array | string): string =>
  createHash('sha256').update(data).digest('hex');

function listFiles(dir: string): string[] {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile() && !f.name.includes('.part') && !f.name.startsWith('.'))
    .map((f) => join(f.parentPath, f.name))
    .sort();
}

function inputDir(e: AssetEntry): string {
  return e.source === 'manual' ? manualDir(ASSETS_SRC, e.id) : sourceDir(ASSETS_SRC, e.id);
}

function preset(e: AssetEntry): unknown {
  switch (e.type) {
    case 'texture':
      return TEXTURE_PRESETS[e.preset];
    case 'model':
      return MODEL_PRESETS[e.preset];
    case 'hdri':
      return HDRI_PRESETS[e.preset];
    case 'audio':
      return { ...AUDIO_PRESETS[e.preset], format: AUDIO_FORMAT, loudnorm: LOUDNORM };
    case 'font':
      return { subsets: e.subsets };
  }
}

function depVersions(): Record<string, string> {
  const pkg: unknown = JSON.parse(readFileSync(join(REPO_ROOT, 'package.json'), 'utf8'));
  const dev = (pkg as { devDependencies?: Record<string, string> }).devDependencies ?? {}; // our own package.json
  return Object.fromEntries(
    ['sharp', '@gltf-transform/core', '@gltf-transform/functions', 'meshoptimizer'].map((d) => [
      d,
      dev[d] ?? '?',
    ]),
  );
}

/** Everything that decides an entry's output bytes. */
function cacheKey(e: AssetEntry, tools: Record<string, string>): string {
  const dir = inputDir(e);
  const inputs = listFiles(dir).map((f) => [relative(dir, f), sha256(readFileSync(f))]);
  return sha256(
    JSON.stringify({ v: BUILD_VERSION, e, preset: preset(e), ktx: KTX_TUNING, tools, inputs }),
  );
}

function outputFile(path: string): OutputFile {
  const data = readFileSync(join(PUBLIC, path));
  return { path, bytes: data.length, sha256: sha256(data) };
}

function intact(r: BuildRecord): boolean {
  return r.files.every((f) => {
    const abs = join(PUBLIC, f.path);
    return existsSync(abs) && sha256(readFileSync(abs)) === f.sha256;
  });
}

/**
 * A voice line with no source here keeps its committed recording (P15.8, ADR-0009): raw takes stay
 * out of git and regenerating one costs quota, so a fresh checkout or another worktree still builds
 * and writes the same registry. Undefined when the line has a source, or nothing is committed.
 */
function committedVoiceLine(e: AssetEntry): BuildRecord | undefined {
  if (e.type !== 'audio' || e.source !== 'elevenlabs' || listFiles(inputDir(e)).length > 0) {
    return undefined;
  }
  const [path] = outputPaths(e, AUDIO_EXTENSIONS[AUDIO_FORMAT]);
  if (path === undefined || !existsSync(join(PUBLIC, path))) return undefined;
  const files = [outputFile(path)];
  return { id: e.id, group: e.group, type: 'audio', files, gpuBytes: 0, url: path, loop: e.loop };
}

async function buildEntry(e: AssetEntry, io: () => Promise<NodeIO>): Promise<BuildRecord> {
  const src = inputDir(e);
  if (e.source === 'procedural') throw new Error(`${e.id}: procedural assets have no builder yet`);
  if (!existsSync(src) || listFiles(src).length === 0) {
    const how =
      e.source === 'elevenlabs'
        ? `pnpm vo:generate --only ${e.sourceId ?? ''}, then pnpm vo:process`
        : 'pnpm assets:fetch';
    throw new Error(`${e.id}: no source files in ${relative(REPO_ROOT, src)} (run ${how})`);
  }
  const [path, ...rest] = outputPaths(e, AUDIO_EXTENSIONS[AUDIO_FORMAT]);
  if (path === undefined) throw new Error(`${e.id}: no outputs`);
  const tmp = mkdtempSync(join(tmpdir(), 'ds-assets-'));
  try {
    for (const p of [path, ...rest]) mkdirSync(dirname(join(PUBLIC, p)), { recursive: true });
    const base = { id: e.id, group: e.group };
    switch (e.type) {
      case 'texture': {
        const out = await buildTexture(e, src, dirname(join(PUBLIC, path)), tmp);
        const maps = Object.fromEntries(out.map((o) => [o.map, relative(PUBLIC, o.path)]));
        const files = out.map((o) => outputFile(relative(PUBLIC, o.path)));
        const gpuBytes = out.reduce((n, o) => n + estimateGpuBytes(o.widthPx, o.heightPx), 0);
        const first = out[0];
        return {
          ...base,
          type: 'texture',
          files,
          gpuBytes,
          maps,
          widthPx: first?.widthPx ?? 0,
          heightPx: first?.heightPx ?? 0,
          ...(e.sizeM === undefined ? {} : { sizeM: e.sizeM }),
        };
      }
      case 'model': {
        const out = await buildModel(e, src, tmp, await io());
        writeFileSync(join(PUBLIC, path), out.glb);
        return {
          ...base,
          type: 'model',
          category: e.category,
          files: [outputFile(path)],
          gpuBytes: out.gpuBytes,
          url: path,
          lodTris: out.lodTris,
          bones: out.bones,
        };
      }
      case 'hdri': {
        const out = buildHdri(e, src, join(PUBLIC, path));
        return { ...base, type: 'hdri', files: [outputFile(path)], url: path, ...out };
      }
      case 'audio': {
        buildAudio(e, src, join(PUBLIC, path));
        return {
          ...base,
          type: 'audio',
          files: [outputFile(path)],
          gpuBytes: 0,
          url: path,
          loop: e.loop,
        };
      }
      case 'font': {
        // Fontsource ships each subset as a woff2 already: copy them, with their ranges.
        const ranges = fontRanges(readFileSync(join(src, 'font.css'), 'utf8'));
        const paths = [path, ...rest];
        const faces = e.subsets.map((subset, i) => {
          const out = paths[i] ?? '';
          const unicodeRange = ranges[subset];
          if (unicodeRange === undefined) throw new Error(`${e.id}: no ${subset} face in font.css`);
          copyFileSync(join(src, `${subset}.woff2`), join(PUBLIC, out));
          return { url: out, unicodeRange };
        });
        return {
          ...base,
          type: 'font',
          files: paths.map(outputFile),
          gpuBytes: 0,
          family: e.family,
          weight: e.weight,
          faces,
        };
      }
    }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

/** Deletes files in the asset output folders that no record produced (removed entries). */
function removeStale(records: readonly BuildRecord[]): string[] {
  const keep = new Set(records.flatMap((r) => r.files.map((f) => join(PUBLIC, f.path))));
  const removed: string[] = [];
  for (const dir of OUTPUT_DIRS) {
    for (const f of listFiles(dir)) {
      if (!keep.has(f)) {
        rmSync(f);
        removed.push(relative(PUBLIC, f));
      }
    }
    // Drop now-empty folders, deepest first.
    if (existsSync(dir)) {
      const dirs = readdirSync(dir, { recursive: true, withFileTypes: true })
        .filter((d) => d.isDirectory())
        .map((d) => join(d.parentPath, d.name))
        .sort((a, b) => b.length - a.length);
      for (const d of dirs) if (readdirSync(d).length === 0) rmSync(d, { recursive: true });
    }
  }
  return removed;
}

function readCache(): Cache {
  if (!existsSync(CACHE_PATH)) return {};
  return JSON.parse(readFileSync(CACHE_PATH, 'utf8')) as Cache; // our own file, written below
}

async function main(): Promise<void> {
  const started = performance.now();
  const args = parseArgs(process.argv.slice(2));
  const manifest = loadManifest();
  const selected = new Set(selectEntries(manifest.assets, args.only).map((e) => e.id));
  const tools = { ...toolVersions(), ...depVersions() };
  if (tools.ktx === 'missing')
    throw new Error('ktx (KTX-Software) is not installed: see MANUAL_SETUP M0.2');
  const cache = readCache();
  let io: NodeIO | undefined;
  const getIO = async (): Promise<NodeIO> => {
    io ??= await createIO();
    return io;
  };

  const records: BuildRecord[] = [];
  const failures: string[] = [];
  let built = 0;
  for (const e of manifest.assets) {
    const cached = cache[e.id];
    try {
      if (!selected.has(e.id)) {
        const record = cached?.record ?? committedVoiceLine(e);
        if (record === undefined)
          throw new Error(`${e.id}: not built yet; run a full pnpm assets:build`);
        records.push(record);
        continue;
      }
      const committed = committedVoiceLine(e);
      if (committed !== undefined) {
        records.push(committed);
        console.log(`· ${e.id}: no source here (raw takes aren't in git); kept the committed file`);
        continue;
      }
      const key = cacheKey(e, tools);
      if (!args.force && cached?.key === key && intact(cached.record)) {
        records.push(cached.record);
        continue;
      }
      const t0 = performance.now();
      const record = await buildEntry(e, getIO);
      cache[e.id] = { key, record };
      writeFileSync(CACHE_PATH, JSON.stringify(cache));
      records.push(record);
      built++;
      console.log(`✔ ${e.id} (${((performance.now() - t0) / 1000).toFixed(1)} s)`);
    } catch (err) {
      failures.push(err instanceof Error ? err.message : String(err));
    }
  }
  if (failures.length > 0) {
    for (const f of failures) console.error(`✖ ${f}`);
    console.error(`\n${failures.length} asset(s) failed; generated files were left unchanged.`);
    process.exitCode = 1;
    return;
  }

  const removed = args.only === undefined ? removeStale(records) : [];
  for (const f of removed) console.log(`- removed stale ${f}`);
  mkdirSync(dirname(REGISTRY_PATH), { recursive: true });
  writeFileSync(REGISTRY_PATH, renderRegistry(records));
  writeFileSync(CREDITS_PATH, renderCredits(manifest));

  console.log(`\n${formatReport(records)}\n`);
  const { errors, warnings } = checkBudgets(records);
  for (const w of warnings) console.warn(`⚠ budget: ${w}`);
  for (const e of errors) console.error(`✖ budget: ${e}`);
  const secs = ((performance.now() - started) / 1000).toFixed(1);
  console.log(`${built} built, ${records.length - built} cached, in ${secs} s.`);
  if (errors.length > 0) process.exitCode = 1;
}

if (import.meta.main) await main();
