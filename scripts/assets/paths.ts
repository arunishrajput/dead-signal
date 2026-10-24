/** Repo locations the asset scripts share. */
import { join } from 'node:path';

export const REPO_ROOT = join(import.meta.dirname, '..', '..');
export const MANIFEST_PATH = join(REPO_ROOT, 'assets', 'manifest.json');
/** Checksums of every fetched file (committed): what a fresh `assets:fetch` must reproduce. */
export const FETCH_LOCK_PATH = join(REPO_ROOT, 'assets', 'fetch.lock.json');
/** Raw downloads (gitignored, re-fetchable). */
export const ASSETS_SRC = join(REPO_ROOT, 'assets-src');

/** `assets-src/<type-prefix>/<name>/` for a fetched entry. */
export function sourceDir(root: string, id: string): string {
  return join(root, ...id.split('/'));
}

/** `assets-src/manual/<type-prefix>/<name>/`: where the owner puts login-gated downloads. */
export function manualDir(root: string, id: string): string {
  return join(root, 'manual', ...id.split('/'));
}
