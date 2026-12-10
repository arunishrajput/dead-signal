/**
 * `pnpm build:inspect [--dir dist]` (P19.1, ADR-0026): checks a release build before it's deployed.
 * Run it after `pnpm build`; exits 1 if any check fails.
 *
 * - **No sourcemaps served:** no `*.map` in the folder, no `sourceMappingURL` in the code.
 * - **Relative URLs:** `index.html` references its scripts and styles as `./…` (the relative base).
 * - **Debug code only behind `?debug`:** leva (the panel) and stats-gl (the overlay) each sit in a
 *   chunk that nothing imports statically, so only their dynamic `import()` (under `?debug`) loads
 *   them. The hook itself (`window.__DS__`) is a runtime gate, checked in the browser.
 * - **Initial JS:** what the page loads before New Game (the entry and its static imports) within
 *   PRD §6.2's 1.2 MB, gzipped.
 * - **Hosting limits:** Cloudflare Pages' 25 MiB a file and 20,000 files.
 * - **Versioned asset URLs:** every `assets/…` file the code names carries `?v=<hash>` and the hash is
 *   that file's content here (P19.1b), so `assets/` can be cached as immutable.
 * - **Licenses:** `third-party-licenses.txt` ships beside `index.html` with a text for every package.
 * - **Version stamp:** `__APP_VERSION__` replaced by `<version>+<commit>`.
 * - **No secrets:** no value from `.env.local` appears in any file (names reported, never values).
 */
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix, relative, resolve, sep } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { gzipSync } from 'node:zlib';

const REPO_ROOT = resolve(import.meta.dirname, '../..');

/** PRD §6.2: initial JS (gzip/brotli) ≤ 1.2 MB; the game chunk loads on New Game. */
export const INITIAL_JS_GZIP_BYTES = 1_200_000;
/** Cloudflare Pages (developers.cloudflare.com/pages/platform/limits): 25 MiB a file. */
export const MAX_FILE_BYTES = 25 * 1024 * 1024;
/** Cloudflare Pages' Free plan: 20,000 files a site. */
export const MAX_FILES = 20_000;

/** A string only each debug library's code holds (checked against the build at P19.1). */
export const DEBUG_MARKERS = { leva: 'leva__panel', 'stats-gl': 'stats-gl:' } as const;

const TEXT_EXTENSIONS = ['.js', '.mjs', '.css', '.html', '.json', '.txt', '.svg', '.webmanifest'];

export type Check = { readonly name: string; readonly ok: boolean; readonly detail: string };

/** Static `import … from"./x.js"` / `import"./x.js"` specifiers of a built chunk, not `import()`. */
export function staticImports(code: string): string[] {
  const found = new Set<string>();
  for (const match of code.matchAll(/(?:\bfrom|\bimport)\s*["'`](\.{1,2}\/[^"'`]+?\.js)["'`]/g)) {
    if (match[1]) found.add(match[1]);
  }
  return [...found];
}

/** Script and stylesheet URLs `index.html` loads (entry, modulepreloads, styles). */
export function htmlReferences(html: string): string[] {
  const refs: string[] = [];
  for (const match of html.matchAll(/<(?:script|link)\b[^>]*?\b(?:src|href)="([^"]+)"/g)) {
    const url = match[1];
    if (url && !url.startsWith('data:')) refs.push(url);
  }
  return refs;
}

/**
 * Every file reachable from `index.html` through static imports, as paths relative to the build
 * folder (posix). `read` returns a file's text, or undefined when it's missing.
 */
export function initialGraph(html: string, read: (path: string) => string | undefined): string[] {
  const seen = new Set<string>();
  const queue = htmlReferences(html).map((url) => posix.normalize(url.replace(/^\.?\//, '')));
  while (queue.length > 0) {
    const path = queue.shift() as string;
    if (seen.has(path)) continue;
    seen.add(path);
    if (!path.endsWith('.js')) continue;
    const code = read(path);
    if (code === undefined) continue;
    for (const spec of staticImports(code)) {
      queue.push(posix.normalize(posix.join(posix.dirname(path), spec)));
    }
  }
  return [...seen].sort();
}

export type AssetRef = { readonly path: string; readonly hash: string | undefined };

/** Every asset-build output a chunk names (`assets/<kind>/…`), with its `?v=` hash if any. */
export function assetRefs(code: string): AssetRef[] {
  const found = new Map<string, AssetRef>();
  const pattern =
    /assets\/(?:textures|models|hdri|audio|fonts)\/[^"'`?\s]+?\.(?:ktx2|glb|webm|m4a|mp4|ogg|woff2)(?:\?v=([0-9a-f]+))?/g;
  for (const match of code.matchAll(pattern)) {
    found.set(match[0], { path: match[0].replace(/\?v=.*$/, ''), hash: match[1] });
  }
  return [...found.values()];
}

/** Secret values from an env file's text: every value of 12+ characters (names kept for reports). */
export function secretValues(envText: string): { name: string; value: string }[] {
  return Object.entries(parseEnv(envText))
    .map(([name, value]) => ({ name, value: (value ?? '').trim() }))
    .filter(({ value }) => value.length >= 12);
}

function listFiles(dir: string): string[] {
  return readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => statSync(join(dir, file)).isFile())
    .map((file) => file.split(sep).join('/'))
    .sort();
}

export function inspectBuild(dir: string, envFile: string | undefined): Check[] {
  const files = listFiles(dir);
  const read = (path: string): string | undefined =>
    existsSync(join(dir, path)) ? readFileSync(join(dir, path), 'utf8') : undefined;
  const isText = (file: string): boolean => TEXT_EXTENSIONS.some((ext) => file.endsWith(ext));
  const code = files.filter((file) => file.endsWith('.js') || file.endsWith('.css'));
  const checks: Check[] = [];
  const check = (name: string, ok: boolean, detail: string): void => {
    checks.push({ name, ok, detail });
  };

  const html = read('index.html');
  if (html === undefined) return [{ name: 'index.html', ok: false, detail: 'missing' }];

  const maps = files.filter((file) => file.endsWith('.map'));
  const mapped = code.filter((file) => read(file)?.includes('sourceMappingURL=') === true);
  check(
    'no sourcemaps served',
    maps.length === 0 && mapped.length === 0,
    maps.length + mapped.length === 0
      ? `0 .map files, 0 sourceMappingURL comments in ${code.length} files`
      : `${maps.length} .map files, sourceMappingURL in ${mapped.join(', ') || 'none'}`,
  );

  const refs = htmlReferences(html);
  const absolute = refs.filter((url) => !url.startsWith('./'));
  check(
    'index.html uses relative URLs',
    absolute.length === 0 && refs.length > 0,
    absolute.length === 0
      ? `${refs.length} references, all ./`
      : `not relative: ${absolute.join(', ')}`,
  );

  const initial = initialGraph(html, read);
  const staticallyImported = new Set<string>();
  for (const file of code.filter((f) => f.endsWith('.js'))) {
    for (const spec of staticImports(read(file) ?? '')) {
      staticallyImported.add(posix.normalize(posix.join(posix.dirname(file), spec)));
    }
  }
  for (const [library, marker] of Object.entries(DEBUG_MARKERS)) {
    const holders = code.filter((file) => read(file)?.includes(marker) === true);
    const loadedStatically = holders.filter(
      (file) => staticallyImported.has(file) || initial.includes(file),
    );
    check(
      `${library} loads only on demand`,
      holders.length > 0 && loadedStatically.length === 0,
      holders.length === 0
        ? `marker "${marker}" found nowhere: update DEBUG_MARKERS`
        : loadedStatically.length === 0
          ? `in ${holders.join(', ')}, reached only by import()`
          : `statically loaded: ${loadedStatically.join(', ')}`,
    );
  }

  const initialJs = initial.filter((file) => file.endsWith('.js'));
  const gzipBytes = initialJs.reduce(
    (sum, file) => sum + gzipSync(readFileSync(join(dir, file)), { level: 9 }).length,
    0,
  );
  check(
    'initial JS within PRD §6.2',
    gzipBytes <= INITIAL_JS_GZIP_BYTES,
    `${(gzipBytes / 1e6).toFixed(2)} MB gzipped of ${(INITIAL_JS_GZIP_BYTES / 1e6).toFixed(1)} (${initialJs.join(', ')})`,
  );

  const oversized = files.filter((file) => statSync(join(dir, file)).size > MAX_FILE_BYTES);
  check(
    'within hosting limits',
    oversized.length === 0 && files.length <= MAX_FILES,
    `${files.length} files of ${MAX_FILES}; over 25 MiB: ${oversized.join(', ') || 'none'}`,
  );

  const assets = assetRefs(code.map((file) => read(file) ?? '').join('\n'));
  const stale = assets.filter(({ path, hash }) => {
    if (hash === undefined || !existsSync(join(dir, path))) return true;
    return !createHash('sha256')
      .update(readFileSync(join(dir, path)))
      .digest('hex')
      .startsWith(hash);
  });
  check(
    'asset URLs carry their content hash',
    assets.length > 0 && stale.length === 0,
    stale.length === 0
      ? `${assets.length} URLs, each ?v= matching its file`
      : `${stale.length} of ${assets.length} unversioned, stale or missing: ${stale
          .slice(0, 5)
          .map(({ path, hash }) => `${path}${hash === undefined ? '' : `?v=${hash}`}`)
          .join(', ')}`,
  );

  const licenses = read('third-party-licenses.txt') ?? '';
  const licensed = (licenses.match(/^License: /gm) ?? []).length;
  check(
    'third-party licenses ship',
    licensed > 0 && licenses.includes('\nthree '),
    licensed > 0
      ? `${licensed} packages in third-party-licenses.txt`
      : 'third-party-licenses.txt missing',
  );

  const stamp = code.map((file) => read(file)?.match(/\b\d+\.\d+\.\d+\+[0-9a-f]{7,}\b/)?.[0]);
  const version = stamp.find((value) => value !== undefined);
  check(
    'version stamped',
    version !== undefined,
    version ?? '__APP_VERSION__ not found as <version>+<commit>',
  );

  if (envFile !== undefined && existsSync(envFile)) {
    const secrets = secretValues(readFileSync(envFile, 'utf8'));
    const texts = files.filter(isText);
    const leaked = secrets.filter(({ value }) =>
      texts.some((file) => read(file)?.includes(value) === true),
    );
    check(
      'no secrets from .env.local',
      leaked.length === 0,
      leaked.length === 0
        ? `${secrets.length} values checked against ${texts.length} text files`
        : `found the value of ${leaked.map(({ name }) => name).join(', ')}`,
    );
  } else {
    check('no secrets from .env.local', true, 'no .env.local: nothing to check');
  }
  return checks;
}

function main(): void {
  const { values } = parseArgs({ options: { dir: { type: 'string', default: 'dist' } } });
  const dir = resolve(REPO_ROOT, values.dir);
  const checks = inspectBuild(dir, join(REPO_ROOT, '.env.local'));
  console.log(`Inspecting ${relative(REPO_ROOT, dir) || '.'}/`);
  for (const { name, ok, detail } of checks) console.log(`${ok ? '✔' : '✘'} ${name}: ${detail}`);
  const failed = checks.filter(({ ok }) => !ok).length;
  console.log(failed === 0 ? 'All checks passed.' : `${failed} check(s) failed.`);
  if (failed > 0) process.exitCode = 1;
}

if (import.meta.main) main();
