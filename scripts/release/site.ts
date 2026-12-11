/**
 * The website on Cloudflare Pages (P19.2, ADR-0026), by direct upload with wrangler:
 *
 * - `pnpm site:check`: the two values in `.env.local` (MANUAL_SETUP M19.1), proven by listing the
 *   account's Pages projects with them.
 * - `pnpm site:create`: creates the `dead-signal` project (production branch `main`). Once.
 * - `pnpm site:deploy [--preview <name>]`: builds, runs `build:inspect`, and uploads `dist/`. Without
 *   `--preview` it's production (`https://dead-signal-v1.pages.dev`), and the working tree must be clean
 *   so the site is exactly a commit; with it, a preview at `https://<name>.dead-signal-v1.pages.dev`.
 * - `pnpm site:dev`: serves `dist/` the way Pages does (`_headers` included) on :8788, no account.
 *
 * Secrets: the token and account id are read from `.env.local` and handed to wrangler's process
 * only; nothing prints them. Wrangler's telemetry is off, and it's told not to load `.env*` files
 * itself (`pages dev` would otherwise bind every value in `.env.local`, the ElevenLabs key too).
 */
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs, parseEnv } from 'node:util';
import { inspectBuild } from '../build/inspect.ts';

const REPO_ROOT = resolve(import.meta.dirname, '../..');
export const PROJECT = 'dead-signal-v1';
export const PRODUCTION_BRANCH = 'main';
const ENV_FILE = join(REPO_ROOT, '.env.local');
const DIST = join(REPO_ROOT, 'dist');
const TOKEN = 'CLOUDFLARE_API_TOKEN';
const ACCOUNT = 'CLOUDFLARE_ACCOUNT_ID';

export type Credentials = { readonly token: string; readonly account: string };

/** The Cloudflare values in an env file's text, or the names that are missing. */
export function readCredentials(envText: string): Credentials | { missing: string[] } {
  const env = parseEnv(envText);
  const token = env[TOKEN]?.trim() ?? '';
  const account = env[ACCOUNT]?.trim() ?? '';
  const missing = [token ? undefined : TOKEN, account ? undefined : ACCOUNT].filter(
    (name): name is string => name !== undefined,
  );
  return missing.length > 0 ? { missing } : { token, account };
}

/** A preview's branch name: what Pages accepts in a subdomain (lowercase, digits, hyphens). */
export function previewBranch(name: string): string {
  const branch = name.trim().toLowerCase();
  if (!/^[a-z0-9](?:[a-z0-9-]{0,26}[a-z0-9])?$/.test(branch) || branch === PRODUCTION_BRANCH) {
    throw new Error(
      `--preview ${name}: use 1–28 lowercase letters, digits and hyphens, not "${PRODUCTION_BRANCH}"`,
    );
  }
  return branch;
}

export type DeployOptions = {
  readonly branch: string;
  readonly commitHash: string;
  readonly commitMessage: string;
  readonly dirty: boolean;
};

/** `wrangler pages deploy` arguments for `dist/`. */
export function deployArgs(o: DeployOptions): string[] {
  return [
    'pages',
    'deploy',
    'dist',
    `--project-name=${PROJECT}`,
    `--branch=${o.branch}`,
    `--commit-hash=${o.commitHash}`,
    `--commit-message=${o.commitMessage.slice(0, 384)}`,
    `--commit-dirty=${o.dirty}`,
  ];
}

function credentials(): Credentials {
  if (!existsSync(ENV_FILE)) {
    throw new Error('.env.local not found: see docs/MANUAL_SETUP.md § M19.1');
  }
  const found = readCredentials(readFileSync(ENV_FILE, 'utf8'));
  if ('missing' in found) {
    throw new Error(
      `${found.missing.join(' and ')} not set in .env.local: see docs/MANUAL_SETUP.md § M19.1`,
    );
  }
  return found;
}

/** Runs wrangler with the credentials (and without the repo's other secrets) in its environment. */
function wrangler(args: readonly string[], creds?: Credentials): number {
  const env: NodeJS.ProcessEnv = {
    ...process.env,
    WRANGLER_SEND_METRICS: 'false',
    CLOUDFLARE_LOAD_DEV_VARS_FROM_DOT_ENV: 'false',
  };
  delete env.ELEVENLABS_API_KEY;
  if (creds) {
    env[TOKEN] = creds.token;
    env[ACCOUNT] = creds.account;
  }
  const bin = join(REPO_ROOT, 'node_modules/.bin/wrangler');
  const result = spawnSync(bin, args, { cwd: REPO_ROOT, env, stdio: 'inherit' });
  return result.status ?? 1;
}

const git = (...args: string[]): string =>
  execFileSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8' }).trim();

function buildAndInspect(): void {
  const build = spawnSync('pnpm', ['build'], { cwd: REPO_ROOT, stdio: 'inherit' });
  if (build.status !== 0) throw new Error('pnpm build failed');
  const checks = inspectBuild(DIST, ENV_FILE);
  for (const { name, ok, detail } of checks) console.log(`${ok ? '✔' : '✘'} ${name}: ${detail}`);
  if (checks.some(({ ok }) => !ok)) throw new Error('build:inspect failed: nothing was uploaded');
}

function deploy(preview: string | undefined): number {
  const creds = credentials();
  const dirty = git('status', '--porcelain') !== '';
  const branch = preview === undefined ? PRODUCTION_BRANCH : previewBranch(preview);
  if (preview === undefined && dirty) {
    throw new Error(
      'production deploys need a clean working tree (commit first, or use --preview)',
    );
  }
  buildAndInspect();
  return wrangler(
    deployArgs({
      branch,
      commitHash: git('rev-parse', 'HEAD'),
      commitMessage: git('log', '-1', '--format=%s'),
      dirty,
    }),
    creds,
  );
}

function main(): void {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { preview: { type: 'string' } },
  });
  const command = positionals[0];
  let status: number;
  switch (command) {
    case 'check': {
      const creds = credentials();
      console.log(`${TOKEN} and ${ACCOUNT} found in .env.local (values not shown).`);
      // Not `wrangler whoami`: it lists the user's accounts, which a Pages-only token can't read.
      // Listing the account's projects proves the token and the account id together.
      status = wrangler(['pages', 'project', 'list'], creds);
      break;
    }
    case 'create':
      // `--force`: wrangler (4.17x), when it detects an AI agent, hands a new Pages project to a
      // Workers static-assets deploy instead. The token is Pages-only and the site is built for
      // Pages (`_headers`, `404.html`, previews, pages.dev; ADR-0026), so create it on Pages.
      // Only creation needs it: commands on an existing Pages project aren't delegated.
      status = wrangler(
        [
          'pages',
          'project',
          'create',
          PROJECT,
          `--production-branch=${PRODUCTION_BRANCH}`,
          '--force',
        ],
        credentials(),
      );
      break;
    case 'deploy':
      status = deploy(values.preview);
      break;
    case 'dev':
      if (!existsSync(join(DIST, 'index.html'))) throw new Error('no dist/: run pnpm build first');
      status = wrangler(['pages', 'dev', 'dist', '--port=8788']);
      break;
    default:
      throw new Error(
        'usage: node scripts/release/site.ts check | create | deploy [--preview <name>] | dev',
      );
  }
  process.exitCode = status;
}

if (import.meta.main) {
  try {
    main();
  } catch (error) {
    console.error(`✘ ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
