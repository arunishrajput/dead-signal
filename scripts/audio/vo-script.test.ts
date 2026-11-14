import { describe, expect, it } from 'vitest';
import {
  CONTRACT_LINE_IDS,
  RIDDLE_ANSWER_WORDS,
  VOICE_SCRIPT,
} from '../../src/content/audio/script/index.ts';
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

  it('holds every line id the game references', () => {
    const ids = new Set(VOICE_SCRIPT.map((l) => l.id));
    expect(CONTRACT_LINE_IDS.filter((id) => !ids.has(id))).toEqual([]);
    expect(CONTRACT_LINE_IDS.length).toBe(91);
  });

  it('is about 250 lines (±30)', () => {
    expect(VOICE_SCRIPT.length).toBeGreaterThanOrEqual(220);
    expect(VOICE_SCRIPT.length).toBeLessThanOrEqual(280);
  });

  it('names lines by chapter: line:<chapter>-<slug> unless the contract fixes the id', () => {
    const contract = new Set(CONTRACT_LINE_IDS);
    const loose = VOICE_SCRIPT.filter(
      (l) => !contract.has(l.id) && !l.id.startsWith(`line:${l.chapter}-`) && l.chapter !== 'any',
    );
    expect(loose.map((l) => l.id)).toEqual([]);
  });

  it('offers at least six decoy words on the dial besides the answers', () => {
    const answers = new Set(RIDDLE_ANSWER_WORDS.map((w) => `line:word-${w}`));
    const words = VOICE_SCRIPT.filter((l) => l.id.startsWith('line:word-'));
    expect(words.filter((l) => !answers.has(l.id)).length).toBeGreaterThanOrEqual(6);
    for (const w of words) expect(w.radio, w.id).toBe(true);
  });

  const byId = (id: string) => {
    const l = VOICE_SCRIPT.find((x) => x.id === id);
    if (!l) throw new Error(`missing ${id}`);
    return l;
  };

  it('reads the right names on the nights that matter (GDD §2.3, §4)', () => {
    expect(byId('line:n1-broadcast-name-4').en).toContain('Bhola Prasad Joshi');
    expect(byId('line:n3-broadcast-name-4').en).toContain('Dinesh Rawat');
    expect(byId('line:broadcast-name-vikram').en).toContain('Vikram Negi');
    for (let n = 1; n <= 5; n++) {
      for (const part of ['intro', 'name-1', 'name-2', 'name-3', 'name-4', 'outro']) {
        const l = byId(`line:n${n}-broadcast-${part}`);
        expect([l.speaker, l.radio], l.id).toEqual(['vetala', true]);
      }
    }
  });

  it('keeps the register loop’s gap where Vikram Negi should be (GDD §10)', () => {
    const register = Array.from({ length: 8 }, (_, i) => byId(`line:register-${i + 1}`));
    const text = register.map((l) => l.en).join(' ');
    expect(text).not.toContain('Vikram');
    const neelam = register.findIndex((l) => l.en.includes('Neelam Negi'));
    expect(register[neelam + 1]?.en).toMatch(/^Vimla Pant/);
    expect(register.at(-1)?.en).toContain('Sharda Negi');
  });

  it('holds the Third Call and the true ending’s words (GDD §5)', () => {
    expect(byId('line:third-call-3').roman).toBe('Vikram… beta… Vikram.');
    expect(
      ['line:third-call-1', 'line:third-call-2', 'line:third-call-3'].map((id) => byId(id).speaker),
    ).toEqual(['sharda', 'sharda', 'sharda']);
    expect(byId('line:sharda-main-hoon').roman).toBe('Main hoon.');
    expect(byId('line:n5-empty').en).toBe(
      'You are silent because you are empty, not because you are wise.',
    );
    expect(byId('line:ending-b-3').roman).toContain('Aaj ki chitthiyan aayi hain…');
    expect(byId('line:real-midnight-1').en).toContain('late where you are');
  });

  it('keeps most lines short (under 12 Hindi words) and every text trimmed', () => {
    const words = (s: string): number => s.split(/\s+/).filter(Boolean).length;
    const short = VOICE_SCRIPT.filter((l) => words(l.hi) < 12).length;
    expect(short / VOICE_SCRIPT.length).toBeGreaterThan(0.6);
    for (const l of VOICE_SCRIPT) {
      expect(l.hi, l.id).toBe(l.hi.trim());
      expect(l.en, l.id).toBe(l.en.trim());
    }
  });

  it('writes the Hindi in Devanagari, not Latin letters', () => {
    for (const l of VOICE_SCRIPT) expect(/[A-Za-z]/.test(l.hi), l.id).toBe(false);
  });
});
