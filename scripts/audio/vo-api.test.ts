import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createElevenLabs,
  KEY_VAR,
  loadApiKey,
  parseSharedVoice,
  parseSubscription,
  ttsBody,
} from './vo-api.ts';

const FAKE_KEY = 'test-key-0123456789abcdef-not-real';

type Call = { url: string; init: RequestInit };

function fakeFetch(status: number, body: unknown, calls: Call[]): typeof fetch {
  return (async (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), init: init ?? {} });
    const payload =
      body instanceof Uint8Array ? new Blob([new Uint8Array(body)]) : JSON.stringify(body);
    return new Response(payload, { status });
  }) as typeof fetch;
}

describe('ElevenLabs client', () => {
  it('sends the key only in the xi-api-key header, never in the URL', async () => {
    const calls: Call[] = [];
    const api = createElevenLabs(FAKE_KEY, fakeFetch(200, new Uint8Array(2048), calls));
    await api.textToSpeech({
      voiceId: 'CjPc03RwvecE9KrYONtU',
      modelId: 'eleven_v4',
      text: 'नमस्ते।',
      languageCode: 'hi',
      outputFormat: 'mp3_44100_192',
      settings: { stability: 0.5, similarity_boost: 0.8, style: 0, use_speaker_boost: true },
    });
    const call = calls[0];
    if (call === undefined) throw new Error('no request made');
    expect(call.url).toBe(
      'https://api.elevenlabs.io/v1/text-to-speech/CjPc03RwvecE9KrYONtU?output_format=mp3_44100_192',
    );
    expect(call.url).not.toContain(FAKE_KEY);
    expect((call.init.headers as Record<string, string>)['xi-api-key']).toBe(FAKE_KEY);
    expect(String(call.init.body)).not.toContain(FAKE_KEY);
  });

  it('reports API errors without the key', async () => {
    const calls: Call[] = [];
    const api = createElevenLabs(
      FAKE_KEY,
      fakeFetch(401, { detail: { status: 'payment_issue' } }, calls),
    );
    const err = await api.subscription().catch((e: unknown) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toMatch(/HTTP 401.*payment_issue/);
    expect((err as Error).message).not.toContain(FAKE_KEY);
  });

  it('leaves style out of the body when it is 0 (Eleven v4 has none)', () => {
    const body = ttsBody({
      voiceId: 'v',
      modelId: 'eleven_v4',
      text: 't',
      seed: 7,
      outputFormat: 'mp3_44100_192',
      settings: { stability: 0, similarity_boost: 0.95, style: 0, use_speaker_boost: true },
    });
    expect(body).toEqual({
      text: 't',
      model_id: 'eleven_v4',
      voice_settings: { stability: 0, similarity_boost: 0.95, use_speaker_boost: true },
      seed: 7,
    });
  });

  it('parses the subscription, including its standing', () => {
    expect(
      parseSubscription({
        tier: 'creator',
        character_count: 33_924,
        character_limit: 131_000,
        next_character_count_reset_unix: 1_793_787_547,
        status: 'past_due',
        has_open_invoices: true,
      }),
    ).toEqual({
      tier: 'creator',
      characterCount: 33_924,
      characterLimit: 131_000,
      nextResetUnix: 1_793_787_547,
      status: 'past_due',
      hasOpenInvoices: true,
    });
    expect(() => parseSubscription({ tier: 'creator' })).toThrow(/character_limit/);
  });

  it('parses a Voice Library voice', () => {
    const v = parseSharedVoice({
      voice_id: 'CjPc03RwvecE9KrYONtU',
      public_owner_id: 'owner',
      name: 'Ritu Rathore - Soulful, Expressive',
      language: 'hi',
      gender: 'female',
      age: 'middle_aged',
      cloned_by_count: 428,
    });
    expect([v.voiceId, v.language, v.clonedByCount, v.previewUrl]).toEqual([
      'CjPc03RwvecE9KrYONtU',
      'hi',
      428,
      null,
    ]);
  });
});

describe('loading the key', () => {
  const dirs: string[] = [];
  beforeEach(() => {
    delete process.env[KEY_VAR];
  });
  afterEach(() => {
    for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
    delete process.env[KEY_VAR];
  });

  it('reads ELEVENLABS_API_KEY from the env file', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-vo-'));
    dirs.push(dir);
    writeFileSync(join(dir, '.env.local'), `${KEY_VAR}=${FAKE_KEY}\n`);
    expect(loadApiKey(join(dir, '.env.local'))).toBe(FAKE_KEY);
  });

  it('fails without echoing anything secret when the file or the variable is missing', () => {
    const dir = mkdtempSync(join(tmpdir(), 'ds-vo-'));
    dirs.push(dir);
    expect(() => loadApiKey(join(dir, 'missing.env'))).toThrow(/--env-file/);
    writeFileSync(join(dir, 'other.env'), 'OTHER=1\n');
    expect(() => loadApiKey(join(dir, 'other.env'))).toThrow(/ELEVENLABS_API_KEY is not set/);
  });
});
