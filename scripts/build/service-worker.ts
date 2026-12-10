/**
 * Writes `sw.js`, the offline cache (P19.4, ADR-0026): `sw.template.js` with this build's manifest
 * above it. The shell is the scope's root (index.html), every script, style and wasm file the bundle
 * emits, and the root's small files; the assets are every URL the asset registry names. A new build
 * changes the manifest, so browsers see a new worker and the title offers the update.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

export const SERVICE_WORKER_FILE = 'sw.js';

export type SwManifest = {
  readonly version: string;
  /**
   * Names this build's shell cache: a hash of the shell and asset lists. Two builds of one commit
   * (a preview from a dirty tree) differ here though their `version` doesn't, so a new worker's
   * install never writes into the cache the active one still serves from.
   */
  readonly cache: string;
  readonly shell: readonly string[];
  readonly assets: readonly string[];
};

/** The manifest for a build: its lists and the hash that names its shell cache. */
export function swManifest(
  version: string,
  shell: readonly string[],
  assets: readonly string[],
): SwManifest {
  const cache = createHash('sha256')
    .update(JSON.stringify({ shell, assets }))
    .digest('hex')
    .slice(0, 12);
  return { version, cache, shell, assets };
}

/** Root files the game reads besides its bundle (copied from `public/`, or written by a plugin). */
export const ROOT_FILES = ['credits.json', 'third-party-licenses.txt'] as const;

/** The shell: the scope's root (`./`), the root files, and the bundle's scripts, styles and wasm. */
export function shellFiles(bundleFiles: readonly string[]): string[] {
  const code = bundleFiles.filter(
    (file) => /\.(?:js|css|wasm)$/.test(file) && file !== SERVICE_WORKER_FILE,
  );
  return ['./', ...ROOT_FILES, ...[...new Set(code)].sort()];
}

type RegistryRecord = {
  readonly group: string;
  readonly url?: string;
  readonly maps?: Readonly<Record<string, string | undefined>>;
  readonly faces?: readonly { readonly url: string }[];
};

/** Preload groups the game itself never loads (the `?level=assets` viewer's). */
export const UNCACHED_GROUPS: readonly string[] = ['dev'];

/**
 * Every file URL the generated asset registry names (models, texture maps, HDRIs, audio, fonts),
 * but the groups only debug levels use.
 */
export function registryUrls(table: Readonly<Record<string, RegistryRecord>>): string[] {
  const urls = new Set<string>();
  for (const record of Object.values(table)) {
    if (UNCACHED_GROUPS.includes(record.group)) continue;
    if (record.url) urls.add(record.url);
    for (const url of Object.values(record.maps ?? {})) if (url) urls.add(url);
    for (const face of record.faces ?? []) urls.add(face.url);
  }
  return [...urls].sort();
}

export function renderServiceWorker(manifest: SwManifest, template: string): string {
  return `const MANIFEST = ${JSON.stringify(manifest)};\n${template}`;
}

/** `vite build` only (dev has no worker: it would serve stale modules over HMR). */
export function serviceWorker(options: {
  readonly version: string;
  readonly registry: Readonly<Record<string, RegistryRecord>>;
}): Plugin {
  const template = readFileSync(join(import.meta.dirname, 'sw.template.js'), 'utf8');
  return {
    name: 'ds:service-worker',
    apply: 'build',
    generateBundle(_options, bundle) {
      const manifest = swManifest(
        options.version,
        shellFiles(Object.keys(bundle)),
        registryUrls(options.registry),
      );
      this.emitFile({
        type: 'asset',
        fileName: SERVICE_WORKER_FILE,
        source: renderServiceWorker(manifest, template),
      });
    },
  };
}
