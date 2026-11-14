/**
 * `node scripts/audio/vo-voices.ts [--env-file <path>] [--mine] [--<filter> <value> …]`: lists
 * voices for casting (read-only). `--mine` lists the account's voices; otherwise the Voice Library
 * (`GET /v1/shared-voices`), with any of its filters passed through, e.g.
 * `--language hi --gender female --age middle_aged --search warm --page_size 30`.
 * Prints ids, names, labels and preview links: never the key.
 */
import { join } from 'node:path';
import { REPO_ROOT } from '../assets/paths.ts';
import { createElevenLabs, loadApiKey } from './vo-api.ts';

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  let envFile = join(REPO_ROOT, '.env.local');
  let mine = false;
  const query: Record<string, string> = { page_size: '30' };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--env-file') envFile = argv[++i] ?? '';
    else if (a === '--mine') mine = true;
    else if (a.startsWith('--')) query[a.slice(2)] = argv[++i] ?? '';
    else throw new Error(`unknown argument ${a}`);
  }
  const api = createElevenLabs(loadApiKey(envFile));
  if (mine) {
    for (const v of await api.voices()) {
      const labels = Object.entries(v.labels)
        .map(([k, val]) => `${k}=${val}`)
        .join(' ');
      console.log(`${v.voiceId}  ${v.name} [${v.category}] ${labels}`);
    }
    return;
  }
  for (const v of await api.sharedVoices(query)) {
    console.log(
      `${v.voiceId} owner=${v.publicOwnerId}  ${v.name}  (${v.language}/${v.accent}, ${v.gender}, ${v.age}, ${v.useCase}, ${v.descriptive}; used by ${v.clonedByCount})`,
    );
    if (v.description) console.log(`    ${v.description.replace(/\s+/g, ' ').slice(0, 220)}`);
    if (v.previewUrl) console.log(`    preview: ${v.previewUrl}`);
  }
}

if (import.meta.main) await main();
