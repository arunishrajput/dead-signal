/**
 * `pnpm assets:validate`: checks `assets/manifest.json` against the schema, then the things a
 * schema can't see (referenced files and MANUAL_SETUP sections exist). Exits 1 on any issue.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { MANIFEST_PATH, REPO_ROOT } from './paths.ts';
import type { Manifest } from './schema.ts';
import { parseManifest } from './schema.ts';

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
  return manualSection(manualSetup, section) !== undefined;
}

/** The text of a MANUAL_SETUP section, from its `### M3.1: …` heading to the next heading. */
export function manualSection(manualSetup: string, section: string): string | undefined {
  const lines = manualSetup.split('\n');
  const heading = new RegExp(`^###\\s+${section.replace('.', '\\.')}:`);
  const start = lines.findIndex((l) => heading.test(l));
  if (start < 0) return undefined;
  const end = lines.findIndex((l, i) => i > start && /^#{1,3}\s/.test(l));
  return lines
    .slice(start, end < 0 ? undefined : end)
    .join('\n')
    .trimEnd();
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
