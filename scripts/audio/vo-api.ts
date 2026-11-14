/**
 * The ElevenLabs API, as much of it as the voice pipeline uses (ADR-0009): the subscription
 * (quota), the voice lists (casting, read-only) and text-to-speech. Node only, never in the game.
 *
 * Secret handling (CLAUDE.md, hard): the key comes from `ELEVENLABS_API_KEY` in an env file read
 * with `process.loadEnvFile`. It travels only in the `xi-api-key` header: never in a URL, a log
 * line, an error message or a file. Errors quote the API's response body, which never holds it.
 */
import { existsSync } from 'node:fs';

export const API_BASE = 'https://api.elevenlabs.io';
export const KEY_VAR = 'ELEVENLABS_API_KEY';

/** Reads the key from `envFile` (`KEY=value` lines). Throws without ever echoing a value. */
export function loadApiKey(envFile: string): string {
  if (!existsSync(envFile)) {
    throw new Error(
      `${envFile} not found: pass --env-file <path to .env.local> (MANUAL_SETUP M15.1)`,
    );
  }
  process.loadEnvFile(envFile);
  const key = process.env[KEY_VAR]?.trim();
  if (!key) throw new Error(`${KEY_VAR} is not set in ${envFile}`);
  return key;
}

export type Subscription = {
  readonly tier: string;
  readonly characterCount: number;
  readonly characterLimit: number;
  /** Unix seconds, when the count resets. */
  readonly nextResetUnix: number | null;
  /** Stripe-style: `active`, `trialing`, `past_due`, `unpaid`, `canceled`… */
  readonly status: string;
  /** An unpaid invoice: ElevenLabs refuses text-to-speech until it's paid. */
  readonly hasOpenInvoices: boolean;
};

export type VoiceSettingsBody = {
  readonly stability: number;
  readonly similarity_boost: number;
  /** Not in Eleven v4 (its docs: "Style and Speed sliders are not available"); sent only when > 0. */
  readonly style?: number;
  readonly use_speaker_boost: boolean;
};

export type TtsRequest = {
  readonly voiceId: string;
  readonly modelId: string;
  readonly text: string;
  readonly settings: VoiceSettingsBody;
  /** ISO 639-1; `hi` for the script. */
  readonly languageCode?: string;
  /** Makes a retake reproducible as far as the model allows (not guaranteed). */
  readonly seed?: number;
  /** ElevenLabs' `output_format`, e.g. `mp3_44100_128`. */
  readonly outputFormat: string;
};

export type ApiVoice = {
  readonly voiceId: string;
  readonly name: string;
  readonly category: string;
  readonly labels: Readonly<Record<string, string>>;
  readonly description: string;
  readonly previewUrl: string | null;
};

export type SharedVoice = ApiVoice & {
  readonly publicOwnerId: string;
  readonly language: string;
  readonly accent: string;
  readonly gender: string;
  readonly age: string;
  readonly useCase: string;
  readonly descriptive: string;
  readonly clonedByCount: number;
};

export type ElevenLabs = {
  subscription(): Promise<Subscription>;
  /** The account's own voices (premade, added from the library, designed). */
  voices(): Promise<ApiVoice[]>;
  /** The Voice Library, filtered (`language`, `gender`, `age`, `search`, `page_size`, …). */
  sharedVoices(query: Readonly<Record<string, string>>): Promise<SharedVoice[]>;
  /** Adds a library voice to the account under `name` (the API needs it there to speak). */
  addSharedVoice(publicOwnerId: string, voiceId: string, name: string): Promise<string>;
  textToSpeech(req: TtsRequest): Promise<Uint8Array>;
};

type Fetch = typeof globalThis.fetch;

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const rec = (v: unknown): Record<string, unknown> =>
  typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {}; // narrowed JSON

function labelsOf(v: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(rec(v)).filter((e): e is [string, string] => typeof e[1] === 'string'),
  );
}

/** Parses `GET /v1/user/subscription` (pure). */
export function parseSubscription(json: unknown): Subscription {
  const o = rec(json);
  if (typeof o.character_limit !== 'number' || typeof o.character_count !== 'number') {
    throw new Error('subscription response lacks character_limit/character_count');
  }
  const reset = o.next_character_count_reset_unix;
  return {
    tier: str(o.tier),
    characterCount: o.character_count,
    characterLimit: o.character_limit,
    nextResetUnix: typeof reset === 'number' ? reset : null,
    status: str(o.status) || 'unknown',
    hasOpenInvoices: o.has_open_invoices === true,
  };
}

/** Parses one voice of `GET /v1/voices` (pure). */
export function parseVoice(json: unknown): ApiVoice {
  const o = rec(json);
  return {
    voiceId: str(o.voice_id),
    name: str(o.name),
    category: str(o.category),
    labels: labelsOf(o.labels),
    description: str(o.description),
    previewUrl: typeof o.preview_url === 'string' ? o.preview_url : null,
  };
}

/** Parses one voice of `GET /v1/shared-voices` (pure). */
export function parseSharedVoice(json: unknown): SharedVoice {
  const o = rec(json);
  return {
    ...parseVoice(json),
    publicOwnerId: str(o.public_owner_id),
    language: str(o.language),
    accent: str(o.accent),
    gender: str(o.gender),
    age: str(o.age),
    useCase: str(o.use_case),
    descriptive: str(o.descriptive),
    clonedByCount: num(o.cloned_by_count),
  };
}

/** The JSON body of a text-to-speech request (pure; `style` only when the model can use it). */
export function ttsBody(req: TtsRequest): Record<string, unknown> {
  const { style, ...settings } = req.settings;
  return {
    text: req.text,
    model_id: req.modelId,
    ...(req.languageCode === undefined ? {} : { language_code: req.languageCode }),
    voice_settings: style !== undefined && style > 0 ? { ...settings, style } : settings,
    ...(req.seed === undefined ? {} : { seed: req.seed }),
  };
}

export function createElevenLabs(apiKey: string, fetchImpl: Fetch = globalThis.fetch): ElevenLabs {
  async function call(method: 'GET' | 'POST', path: string, body?: unknown): Promise<Response> {
    const res = await fetchImpl(`${API_BASE}${path}`, {
      method,
      headers: {
        'xi-api-key': apiKey,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(120_000),
    });
    if (!res.ok) {
      const text = (await res.text()).slice(0, 600);
      throw new Error(`${method} ${path.split('?')[0]} → HTTP ${res.status}: ${text}`);
    }
    return res;
  }
  const json = async (path: string): Promise<unknown> => (await call('GET', path)).json();

  return {
    subscription: async () => parseSubscription(await json('/v1/user/subscription')),
    voices: async () => {
      const list = rec(await json('/v1/voices')).voices;
      return Array.isArray(list) ? list.map(parseVoice) : [];
    },
    sharedVoices: async (query) => {
      const qs = new URLSearchParams(query).toString();
      const list = rec(await json(`/v1/shared-voices?${qs}`)).voices;
      return Array.isArray(list) ? list.map(parseSharedVoice) : [];
    },
    addSharedVoice: async (publicOwnerId, voiceId, name) => {
      const res = await call('POST', `/v1/voices/add/${publicOwnerId}/${voiceId}`, {
        new_name: name,
      });
      return str(rec(await res.json()).voice_id);
    },
    textToSpeech: async (req) => {
      const path = `/v1/text-to-speech/${req.voiceId}?output_format=${req.outputFormat}`;
      const res = await call('POST', path, ttsBody(req));
      return new Uint8Array(await res.arrayBuffer());
    },
  };
}
