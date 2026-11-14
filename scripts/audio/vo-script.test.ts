import { describe, expect, it } from 'vitest';
import { VOICE_SCRIPT } from '../../src/content/audio/script/index.ts';
import { VOICES } from '../../src/content/audio/voices.ts';
import type { ScriptLineInput } from '../../src/content/schemas/voice-script.schema.ts';
import {
  lineSlug,
  parseVoiceScript,
  SPEAKERS,
  ttsText,
  VoicesSchema,
} from '../../src/content/schemas/voice-script.schema.ts';

const line = (over: Partial<ScriptLineInput> = {}): ScriptLineInput => ({
  id: 'line:test-1',
  speaker: 'sharda',
  chapter: 'any',
  hi: 'नमस्ते।',
  en: 'Hello.',
  radio: false,
  use: 'test',
  ...over,
});

describe('voice script schema', () => {
  it('rejects duplicate ids', () => {
    expect(() => parseVoiceScript([line(), line()], [])).toThrow(/duplicate voice line ids/);
  });

  it('rejects a script missing a required id', () => {
    expect(() => parseVoiceScript([line()], ['line:test-1', 'line:test-2'])).toThrow(
      /lacks line:test-2/,
    );
  });

  it('rejects empty texts, bad ids and unknown speakers', () => {
    expect(() => parseVoiceScript([line({ hi: '' })], [])).toThrow();
    expect(() => parseVoiceScript([line({ en: '' })], [])).toThrow();
    expect(() => parseVoiceScript([line({ id: 'line:Bad_Id' })], [])).toThrow();
    expect(() => parseVoiceScript([line({ speaker: 'nobody' as 'sharda' })], [])).toThrow();
  });

  it('accepts only bracketed lowercase audio tags', () => {
    expect(() => parseVoiceScript([line({ tags: '[whispering] [slowly]' })], [])).not.toThrow();
    expect(() => parseVoiceScript([line({ tags: 'whispering' })], [])).toThrow();
    expect(() => parseVoiceScript([line({ tags: '[Whispering]' })], [])).toThrow();
  });

  it('puts the tags before the Hindi for ElevenLabs', () => {
    expect(ttsText({ hi: 'नमस्ते।' })).toBe('नमस्ते।');
    expect(ttsText({ hi: 'नमस्ते।', tags: '[whispering]' })).toBe('[whispering] नमस्ते।');
  });

  it('names recordings by the line id without its prefix', () => {
    expect(lineSlug('line:n1-broadcast-name-4')).toBe('n1-broadcast-name-4');
    expect(() => lineSlug('vo/n1')).toThrow();
  });

  it('demands a voice for every speaker', () => {
    const { ghost: _dropped, ...partial } = VOICES;
    expect(VoicesSchema.safeParse(partial).success).toBe(false);
  });
});

describe('VOICE_SCRIPT', () => {
  it('has unique ids and no empty texts', () => {
    const ids = VOICE_SCRIPT.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const l of VOICE_SCRIPT) {
      expect(l.hi.trim().length, l.id).toBeGreaterThan(0);
      expect(l.en.trim().length, l.id).toBeGreaterThan(0);
      expect(l.use.trim().length, l.id).toBeGreaterThan(0);
    }
  });

  it('casts every speaker with Eleven v4', () => {
    for (const s of SPEAKERS) expect(VOICES[s].model, s).toBe('eleven_v4');
    for (const l of VOICE_SCRIPT) expect(VOICES[l.speaker], l.id).toBeDefined();
  });

  it('wears Sharda’s voice for the Vetala (GDD §3)', () => {
    expect(VOICES.vetala.voiceId).toBe(VOICES.sharda.voiceId);
  });

  it('holds the pipeline sample', () => {
    expect(VOICE_SCRIPT.find((l) => l.id === 'line:sample-sharda')?.speaker).toBe('sharda');
  });
});
