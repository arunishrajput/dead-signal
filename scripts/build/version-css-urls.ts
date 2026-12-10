/**
 * Versions the public assets our CSS names (P19.1b, ADR-0026): `url("/assets/…")` gets
 * `?v=<content hash>`, the same characters the asset registry's URLs carry
 * (`scripts/assets/outputs.ts`), so a CSS `@font-face` and the registry fetch one URL per file and
 * everything under `assets/` can be cached as immutable. Vite then rebases the URL for the
 * relative base as before (the query passes through).
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';
import { URL_HASH_CHARS } from '../assets/outputs.ts';

const CSS_URL = /url\((["']?)(\/assets\/[^"')?#]+)\1\)/g;

/** Appends `?v=<hash>` to each `url(/assets/…)` whose file `hashOf` knows; others stay as written. */
export function versionCssUrls(css: string, hashOf: (path: string) => string | undefined): string {
  return css.replace(CSS_URL, (whole, quote: string, path: string) => {
    const hash = hashOf(path);
    return hash === undefined ? whole : `url(${quote}${path}?v=${hash}${quote})`;
  });
}

export function versionCssAssetUrls(publicDir: string): Plugin {
  const hashes = new Map<string, string | undefined>();
  const hashOf = (path: string): string | undefined => {
    if (!hashes.has(path)) {
      const file = join(publicDir, path);
      hashes.set(
        path,
        existsSync(file)
          ? createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, URL_HASH_CHARS)
          : undefined,
      );
    }
    return hashes.get(path);
  };
  return {
    name: 'ds:version-css-asset-urls',
    enforce: 'pre',
    // A rebuilt asset gets a new hash on the next server start or build.
    buildStart: () => hashes.clear(),
    transform(code, id) {
      if (!/\.css(?:$|\?)/.test(id) || !code.includes('/assets/')) return null;
      const out = versionCssUrls(code, hashOf);
      return out === code ? null : { code: out, map: null };
    },
  };
}
