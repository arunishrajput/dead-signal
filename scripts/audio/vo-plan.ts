/**
 * The voice pipeline's pure core (P15.8, ADR-0009): what a line costs, how a take is keyed in the
 * cache, which lines a run touches and what happens to each, and whether the account's quota
 * covers them. No network and no files: `generate-vo.ts` feeds it what it read.
 */
import { createHash } from 'node:crypto';
import type {
  ScriptLine,
  SpeakerId,
  VoiceCast,
} from '../../src/content/schemas/voice-script.schema.ts';
import { lineSlug, ttsText } from '../../src/content/schemas/voice-script.schema.ts';
import type { Subscription } from './vo-api.ts';

/** The script's language for ElevenLabs (`language_code`, ISO 639-1). */
export const LANGUAGE = 'hi';
/**
 * Raw takes as ElevenLabs sends them; process-vo trims and the asset build re-encodes. 128 kbps:
 * the Starter plan refuses 192 (Creator and above only), and speech re-encoded for the game
 * loses nothing by it.
 */
export const OUTPUT_FORMAT = 'mp3_44100_128';
/** Recordings the owner drops in `assets-src/vo/<slug>.<ext>` replace generation (never overwritten). */
export const OWNER_EXTENSIONS = ['wav', 'mp3', 'ogg', 'flac'] as const;
/** Bump when the request changes in a way the hash inputs don't show, to regenerate everything. */
const TAKE_VERSION = 1;

/** Characters ElevenLabs bills for a line: its text as sent (tags and Hindi), by code point. */
export function lineCost(line: Pick<ScriptLine, 'hi' | 'tags'>): number {
  return [...ttsText(line)].length;
}

/**
 * The cache key of a take: sha256 of everything that decides the audio (the text as sent, the voice
 * id, its settings, the model and the language). A line whose key is unchanged isn't generated again.
 */
export function takeHash(line: Pick<ScriptLine, 'hi' | 'tags'>, cast: VoiceCast): string {
  const s = cast.settings;
  const key = {
    v: TAKE_VERSION,
    text: ttsText(line),
    voiceId: cast.voiceId,
    model: cast.model,
    settings: [s.stability, s.similarityBoost, s.style, s.speakerBoost],
    language: LANGUAGE,
  };
  return createHash('sha256').update(JSON.stringify(key)).digest('hex');
}

/** A seed per line so a retake of the same text is as repeatable as the model allows. */
export function lineSeed(id: string): number {
  return createHash('sha256').update(id).digest().readUInt32BE(0);
}

/** `assets/vo-cache.json` (committed): what was generated, by line id. No audio, no secrets. */
export type VoCacheEntry = {
  /** `takeHash` of the generated take. */
  readonly hash: string;
  /** The raw file under `assets-src/vo/`. */
  readonly file: string;
  /** sha256 of that file, which tells our take from an owner's recording of the same name. */
  readonly sha256: string;
  readonly chars: number;
  readonly voiceId: string;
  readonly model: string;
};
export type VoCache = { readonly version: 1; readonly lines: Record<string, VoCacheEntry> };

export function emptyCache(): VoCache {
  return { version: 1, lines: {} };
}

/** The cache file's text: sorted by id, two-space JSON, so a run with nothing new writes no diff. */
export function renderCache(cache: VoCache): string {
  const lines = Object.fromEntries(
    Object.entries(cache.lines).sort(([a], [b]) => a.localeCompare(b)),
  );
  return `${JSON.stringify({ version: 1, lines }, null, 2)}\n`;
}

export type LineStatus =
  /** An owner recording sits at the line's raw path: it's used, never overwritten. */
  | 'owner'
  /** Generated before with the same key, and the raw take is on disk. */
  | 'cached'
  /** Generated before with the same key, but the raw take isn't here (another checkout): the committed recording stands. */
  | 'shipped'
  /** New or changed: costs characters. */
  | 'generate';

export type PlannedLine = {
  readonly id: string;
  readonly slug: string;
  readonly speaker: SpeakerId;
  readonly voiceName: string;
  readonly status: LineStatus;
  readonly chars: number;
  readonly hash: string;
  /** The owner's file name (status `owner`). */
  readonly ownerFile?: string;
};

/** Raw files found for one slug: file name → sha256. */
export type RawFiles = Readonly<Record<string, string>>;

/** Decides what a run does with one line (pure). */
export function planLine(
  line: ScriptLine,
  cast: VoiceCast,
  cached: VoCacheEntry | undefined,
  raw: RawFiles,
  force: boolean,
): PlannedLine {
  const slug = lineSlug(line.id);
  const hash = takeHash(line, cast);
  const base = { id: line.id, slug, speaker: line.speaker, voiceName: cast.voiceName, hash };
  const chars = lineCost(line);
  const ours = cached !== undefined && raw[cached.file] === cached.sha256;
  const ownerFile = Object.keys(raw)
    .sort()
    .find((f) => !(ours && f === cached?.file));
  if (ownerFile !== undefined) return { ...base, status: 'owner', chars: 0, ownerFile };
  if (!force && cached?.hash === hash) {
    return { ...base, status: ours ? 'cached' : 'shipped', chars: 0 };
  }
  return { ...base, status: 'generate', chars };
}

/** The lines `--only` names (all of them without it); unknown ids fail. */
export function selectLines(
  script: readonly ScriptLine[],
  only: readonly string[] | undefined,
): ScriptLine[] {
  if (only === undefined) return [...script];
  const unknown = only.filter((id) => !script.some((l) => l.id === id));
  if (unknown.length > 0) throw new Error(`not in the voice script: ${unknown.join(', ')}`);
  return script.filter((l) => only.includes(l.id));
}

/** Plans that can be billed: their status counts and the characters to spend. */
export function summarize(plan: readonly PlannedLine[]): Record<LineStatus, number> & {
  readonly chars: number;
} {
  const count = (s: LineStatus): number => plan.filter((p) => p.status === s).length;
  return {
    generate: count('generate'),
    cached: count('cached'),
    shipped: count('shipped'),
    owner: count('owner'),
    chars: plan.reduce((n, p) => n + p.chars, 0),
  };
}

/** Subscription states that may spend quota; anything else (past_due, unpaid…) is refused. */
const USABLE_STATUSES = new Set(['active', 'trialing']);

export type QuotaCheck = {
  readonly remaining: number;
  readonly fits: boolean;
  /** A paid plan in good standing: what ADR-0009's commercial licence needs. */
  readonly paid: boolean;
  readonly ok: boolean;
  /** Why a real run would be refused (empty when ok). */
  readonly problems: readonly string[];
};

export function checkQuota(chars: number, sub: Subscription): QuotaCheck {
  const remaining = sub.characterLimit - sub.characterCount;
  const fits = chars <= remaining;
  const paid = sub.tier !== 'free' && USABLE_STATUSES.has(sub.status) && !sub.hasOpenInvoices;
  const problems: string[] = [];
  if (!fits) {
    problems.push(`${chars} characters needed, ${remaining} left this month`);
  }
  if (!paid) {
    const why = sub.hasOpenInvoices ? `${sub.status}, an open invoice` : sub.status;
    problems.push(
      `the ElevenLabs subscription isn't paid up (${sub.tier}, ${why}): ElevenLabs refuses text-to-speech, and ADR-0009's commercial licence needs a paid plan in good standing (MANUAL_SETUP M15.1)`,
    );
  }
  return { remaining, fits, paid, ok: chars === 0 || problems.length === 0, problems };
}

const n = (x: number): string => x.toLocaleString('en-US');

/** The dry run's per-line listing (pure). */
export function formatPlan(plan: readonly PlannedLine[], total: number): string[] {
  const out = [`Voice lines: ${n(plan.length)} selected of ${n(total)}.`];
  for (const p of plan) {
    const what =
      p.status === 'generate'
        ? `${n(p.chars)} chars`
        : p.status === 'owner'
          ? `owner recording ${p.ownerFile ?? ''}`
          : p.status === 'shipped'
            ? 'unchanged; raw take not here, the committed recording stands (--force regenerates)'
            : 'unchanged';
    out.push(`  ${p.status.padEnd(8)} ${p.id.padEnd(34)} ${p.speaker} (${p.voiceName}): ${what}`);
  }
  const s = summarize(plan);
  out.push(
    `To generate: ${n(s.generate)} line(s), ${n(s.chars)} characters ` +
      `(${n(s.cached)} cached, ${n(s.shipped)} shipped, ${n(s.owner)} owner recordings).`,
  );
  return out;
}

/** The quota lines (pure; no secrets in a subscription). */
export function formatQuota(sub: Subscription, check: QuotaCheck): string[] {
  const reset =
    sub.nextResetUnix === null
      ? ''
      : `; resets ${new Date(sub.nextResetUnix * 1000).toISOString().slice(0, 10)}`;
  return [
    `ElevenLabs: ${sub.tier} plan, status ${sub.status}${sub.hasOpenInvoices ? ' (open invoice)' : ''}; ` +
      `${n(sub.characterCount)} of ${n(sub.characterLimit)} characters used, ${n(check.remaining)} left${reset}.`,
  ];
}

/** One audition clip per speaker for the casting approval (MANUAL_SETUP M15.1): a line that shows the voice. */
export const AUDITION_LINES: Readonly<Record<SpeakerId, string>> = {
  sharda: 'line:n5-sharda-tape-2',
  vetala: 'line:n1-broadcast-intro',
  bhola: 'line:prologue-bhola-recognise',
  jaiswal: 'line:prologue-jaiswal-1',
  vikram: 'line:n4-vikram-gap',
  'child-vikram': 'line:n4-child-throat',
  dinesh: 'line:n3-dinesh-wall-4',
  announcer: 'line:prologue-announcer-ident',
  ghost: 'line:n2-tale-nurse-1',
  kamini: 'line:n1-kamini-1',
  'ghost-man': 'line:n1-tale-tailor-1',
  'ghost-child': 'line:n1-tale-tea-boy-1',
  bhairav: 'line:n3-bhairav-2',
};

export type CliArgs = {
  readonly only?: readonly string[];
  readonly dryRun: boolean;
  readonly force: boolean;
  readonly envFile?: string;
  /** Generate the audition clips instead of lines. */
  readonly audition: boolean;
};

export function parseCliArgs(argv: readonly string[]): CliArgs {
  let only: string[] | undefined;
  let envFile: string | undefined;
  let dryRun = false;
  let force = false;
  let audition = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i] ?? '';
    if (a === '--dry-run') dryRun = true;
    else if (a === '--force') force = true;
    else if (a === '--audition') audition = true;
    else if (a === '--only') only = (argv[++i] ?? '').split(',').filter(Boolean);
    else if (a.startsWith('--only=')) only = a.slice(7).split(',').filter(Boolean);
    else if (a === '--env-file') envFile = argv[++i];
    else if (a.startsWith('--env-file=')) envFile = a.slice(11);
    else throw new Error(`unknown argument ${a}`);
  }
  if (only !== undefined && only.length === 0) throw new Error('--only needs at least one line id');
  if (envFile === '') throw new Error('--env-file needs a path');
  return {
    dryRun,
    force,
    audition,
    ...(only === undefined ? {} : { only }),
    ...(envFile === undefined ? {} : { envFile }),
  };
}
