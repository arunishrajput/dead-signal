import { describe, expect, it } from 'vitest';
import { VOICES } from '../../src/content/audio/voices.ts';
import type { ScriptLine } from '../../src/content/schemas/voice-script.schema.ts';
import type { Subscription } from './vo-api.ts';
import type { VoCacheEntry } from './vo-plan.ts';
import {
  checkQuota,
  emptyCache,
  formatPlan,
  lineCost,
  lineSeed,
  parseCliArgs,
  planLine,
  renderCache,
  selectLines,
  summarize,
  takeHash,
} from './vo-plan.ts';

const line = (over: Partial<ScriptLine> = {}): ScriptLine => ({
  id: 'line:sample-sharda',
  speaker: 'sharda',
  chapter: 'any',
  hi: 'नमस्कार, कालाघाट।',
  en: 'Good evening, Kalaghat.',
  radio: false,
  use: 'test',
  ...over,
});

const sub = (over: Partial<Subscription> = {}): Subscription => ({
  tier: 'creator',
  characterCount: 1000,
  characterLimit: 131_000,
  nextResetUnix: null,
  status: 'active',
  hasOpenInvoices: false,
  ...over,
});

const cast = VOICES.sharda;

describe('cost', () => {
  it('bills the text as sent, tags included, by code point', () => {
    expect(lineCost({ hi: 'नमस्ते' })).toBe(6);
    expect(lineCost({ hi: 'नमस्ते', tags: '[softly]' })).toBe(6 + 9);
  });
});

describe('take hash', () => {
  it('is stable for the same text, voice, settings and model', () => {
    expect(takeHash(line(), cast)).toBe(takeHash(line(), cast));
    expect(takeHash(line(), cast)).toMatch(/^[0-9a-f]{64}$/);
  });

  it('changes with the text, the tags, the voice, the settings or the model', () => {
    const h = takeHash(line(), cast);
    expect(takeHash(line({ hi: 'नमस्कार।' }), cast)).not.toBe(h);
    expect(takeHash(line({ tags: '[softly]' }), cast)).not.toBe(h);
    expect(takeHash(line(), { ...cast, voiceId: 'AAAAAAAAAAAAAAAAAAAA' })).not.toBe(h);
    expect(takeHash(line(), { ...cast, settings: { ...cast.settings, stability: 1 } })).not.toBe(h);
    expect(takeHash(line(), { ...cast, model: 'eleven_v4', note: 'other note' })).toBe(h);
  });

  it('ignores what ElevenLabs never hears (subtitle, direction, use)', () => {
    const h = takeHash(line(), cast);
    expect(takeHash(line({ en: 'Hello.', direction: 'Loud.', use: 'elsewhere' }), cast)).toBe(h);
  });

  it('seeds each line the same way every time', () => {
    expect(lineSeed('line:a')).toBe(lineSeed('line:a'));
    expect(lineSeed('line:a')).not.toBe(lineSeed('line:b'));
    expect(lineSeed('line:a')).toBeLessThanOrEqual(0xffff_ffff);
  });
});

describe('planning a line', () => {
  const hash = takeHash(line(), cast);
  const entry: VoCacheEntry = {
    hash,
    file: 'sample-sharda.mp3',
    sha256: 'abc',
    chars: 17,
    voiceId: cast.voiceId,
    model: 'eleven_v4',
  };

  it('generates a new line and bills it', () => {
    const p = planLine(line(), cast, undefined, {}, false);
    expect([p.status, p.chars, p.slug]).toEqual(['generate', lineCost(line()), 'sample-sharda']);
  });

  it('skips an unchanged line whose take is on disk', () => {
    const p = planLine(line(), cast, entry, { 'sample-sharda.mp3': 'abc' }, false);
    expect([p.status, p.chars]).toEqual(['cached', 0]);
  });

  it('keeps the committed recording when the take is in another checkout', () => {
    expect(planLine(line(), cast, entry, {}, false).status).toBe('shipped');
  });

  it('regenerates a changed line over its own old take, and on --force', () => {
    const changed = line({ hi: 'नमस्कार।' });
    expect(planLine(changed, cast, entry, { 'sample-sharda.mp3': 'abc' }, false).status).toBe(
      'generate',
    );
    expect(planLine(line(), cast, entry, { 'sample-sharda.mp3': 'abc' }, true).status).toBe(
      'generate',
    );
  });

  it('never generates over an owner recording, even with --force', () => {
    const wav = planLine(line(), cast, entry, { 'sample-sharda.wav': 'xyz' }, true);
    expect([wav.status, wav.ownerFile, wav.chars]).toEqual(['owner', 'sample-sharda.wav', 0]);
    // An mp3 that isn't our take (its hash differs from the cache's) is the owner's.
    const mp3 = planLine(line(), cast, entry, { 'sample-sharda.mp3': 'not-ours' }, false);
    expect(mp3.status).toBe('owner');
    const fresh = planLine(line(), cast, undefined, { 'sample-sharda.mp3': 'any' }, false);
    expect(fresh.status).toBe('owner');
  });

  it('totals a run', () => {
    const plan = [
      planLine(line(), cast, undefined, {}, false),
      planLine(line({ id: 'line:b' }), cast, undefined, { 'b.wav': 'x' }, false),
    ];
    expect(summarize(plan)).toEqual({
      generate: 1,
      cached: 0,
      shipped: 0,
      owner: 1,
      chars: lineCost(line()),
    });
    const text = formatPlan(plan, 237).join('\n');
    expect(text).toContain(`line:sample-sharda`);
    expect(text).toContain(`${lineCost(line())} chars`);
    expect(text).toContain('owner recording b.wav');
    expect(text).toContain(`To generate: 1 line(s), ${lineCost(line())} characters`);
  });
});

describe('selection', () => {
  const script = [line(), line({ id: 'line:b' })];
  it('takes every line without --only and fails on unknown ids', () => {
    expect(selectLines(script, undefined)).toHaveLength(2);
    expect(selectLines(script, ['line:b']).map((l) => l.id)).toEqual(['line:b']);
    expect(() => selectLines(script, ['line:nope'])).toThrow(/line:nope/);
  });
});

describe('quota', () => {
  it('lets a paid, active plan spend what it has left', () => {
    const c = checkQuota(500, sub());
    expect([c.remaining, c.fits, c.paid, c.ok]).toEqual([130_000, true, true, true]);
  });

  it('refuses a run the quota does not cover', () => {
    const c = checkQuota(200, sub({ characterCount: 130_900 }));
    expect([c.fits, c.ok]).toEqual([false, false]);
    expect(c.problems[0]).toMatch(/200 characters needed, 100 left/);
  });

  it('refuses a plan that is past due or has an open invoice (ADR-0009)', () => {
    expect(checkQuota(10, sub({ status: 'past_due', hasOpenInvoices: true })).ok).toBe(false);
    expect(checkQuota(10, sub({ hasOpenInvoices: true })).ok).toBe(false);
    expect(checkQuota(10, sub({ tier: 'free' })).ok).toBe(false);
    expect(checkQuota(10, sub({ status: 'past_due' })).problems[0]).toMatch(/M15\.1/);
  });

  it('never blocks a run that spends nothing', () => {
    expect(checkQuota(0, sub({ status: 'past_due', hasOpenInvoices: true })).ok).toBe(true);
  });
});

describe('cache file', () => {
  it('sorts by id and ends with a newline, so an idle run writes the same bytes', () => {
    const cache = emptyCache();
    cache.lines['line:b'] = {
      hash: 'h',
      file: 'b.mp3',
      sha256: 's',
      chars: 1,
      voiceId: 'v',
      model: 'eleven_v4',
    };
    cache.lines['line:a'] = { ...(cache.lines['line:b'] as VoCacheEntry), file: 'a.mp3' };
    const text = renderCache(cache);
    expect(text.indexOf('line:a')).toBeLessThan(text.indexOf('line:b'));
    expect(text.endsWith('}\n')).toBe(true);
    expect(JSON.parse(text)).toEqual({ version: 1, lines: cache.lines });
  });
});

describe('arguments', () => {
  it('parses the flags', () => {
    expect(parseCliArgs([])).toEqual({ dryRun: false, force: false, audition: false });
    expect(
      parseCliArgs(['--dry-run', '--only', 'line:a,line:b', '--env-file', '/x/.env.local']),
    ).toEqual({
      dryRun: true,
      force: false,
      audition: false,
      only: ['line:a', 'line:b'],
      envFile: '/x/.env.local',
    });
    expect(parseCliArgs(['--only=line:a', '--force', '--audition']).only).toEqual(['line:a']);
  });

  it('rejects unknown flags and empty values', () => {
    expect(() => parseCliArgs(['--key', 'x'])).toThrow(/unknown argument/);
    expect(() => parseCliArgs(['--only', ''])).toThrow(/at least one/);
    expect(() => parseCliArgs(['--env-file='])).toThrow(/needs a path/);
  });
});
