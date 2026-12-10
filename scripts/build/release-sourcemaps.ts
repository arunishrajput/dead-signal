/**
 * The release build's sourcemaps (P19.1, ADR-0026): `hidden` (the code carries no
 * `sourceMappingURL`), then moved out of the deployed folder into `<outDir>-sourcemaps/`. They're
 * never served (the repository is private and the maps hold its source), but they decode a fatal
 * screen's minified stack for the build whose version it shows; a release attaches them.
 */
import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Plugin } from 'vite';

/** Moves every `*.map` under `outDir` to the same relative path under `mapsDir`. Returns them. */
export function moveSourcemaps(outDir: string, mapsDir: string): string[] {
  rmSync(mapsDir, { recursive: true, force: true });
  const moved: string[] = [];
  for (const file of readdirSync(outDir, { recursive: true, encoding: 'utf8' }).sort()) {
    if (!file.endsWith('.map')) continue;
    mkdirSync(dirname(join(mapsDir, file)), { recursive: true });
    renameSync(join(outDir, file), join(mapsDir, file));
    moved.push(file);
  }
  return moved;
}

/** `vite build` in production mode only: dev and `--mode test` builds have no maps. */
export function releaseSourcemaps(): Plugin {
  let outDir = '';
  return {
    name: 'ds:release-sourcemaps',
    apply: (_config, env) => env.command === 'build' && env.mode === 'production',
    config: () => ({ build: { sourcemap: 'hidden' } }),
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const moved = moveSourcemaps(outDir, `${outDir}-sourcemaps`);
      this.info(`${moved.length} sourcemaps moved to ${outDir}-sourcemaps (not deployed)`);
    },
  };
}
