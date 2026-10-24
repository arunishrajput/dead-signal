/**
 * `pnpm assets:validate`: checks `assets/manifest.json` against the schema, then the things a
 * schema can't see (referenced files and MANUAL_SETUP sections exist). Exits 1 on any issue.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Manifest } from './schema.ts';
import { parseManifest } from './schema.ts';

export const REPO_ROOT = join(import.meta.dirname, '..', '..');
export const MANIFEST_PATH = join(REPO_ROOT, 'assets', 'manifest.json');

export type RepoView = {
  /** Whether a repo-relative path exists. */
  readonly exists: (path: string) => boolean;
  /** The text of docs/MANUAL_SETUP.md. */
  readonly manualSetup: string;
};

/** Cross-file checks for a parsed manifest; returns one message per problem. */
export function checkManifestRefs(manifest: Manifest, repo: RepoView): string[] {
  const problems: string[] = [];
  for (const e of manifest.assets) {
    if (e.script !== undefined && !repo.exists(e.script)) {
      problems.push(`${e.id}: script ${e.script} doesn't exist`);
    }
    if (e.manual !== undefined && !hasSection(repo.manualSetup, e.manual.section)) {
      problems.push(`${e.id}: docs/MANUAL_SETUP.md has no section ${e.manual.section}`);
    }
  }
  return problems;
}

/** Whether MANUAL_SETUP.md has a `### M3.1: …` heading. */
export function hasSection(manualSetup: string, section: string): boolean {
  return new RegExp(`^###\\s+${section.replace('.', '\\.')}:`, 'm').test(manualSetup);
}

export function loadManifest(path = MANIFEST_PATH): Manifest {
  return parseManifest(JSON.parse(readFileSync(path, 'utf8')));
}

export function repoView(root = REPO_ROOT): RepoView {
  return {
    exists: (p) => existsSync(join(root, p)),
    manualSetup: readFileSync(join(root, 'docs', 'MANUAL_SETUP.md'), 'utf8'),
  };
}

function main(): void {
  let manifest: Manifest;
  try {
    manifest = loadManifest();
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
    return;
  }
  const problems = checkManifestRefs(manifest, repoView());
  for (const p of problems) console.error(`  ${p}`);
  if (problems.length > 0) {
    console.error(`\nAsset manifest check failed: ${problems.length} problem(s).`);
    process.exitCode = 1;
  } else {
    console.log(`Asset manifest valid (${manifest.assets.length} entries).`);
  }
}

if (import.meta.main) main();
