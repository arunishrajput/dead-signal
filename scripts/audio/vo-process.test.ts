import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { VOICES } from '../../src/content/audio/voices.ts';
import type { ScriptLine } from '../../src/content/schemas/voice-script.schema.ts';
import { MANIFEST_PATH } from '../assets/paths.ts';
import { assetEntrySchema, parseManifest } from '../assets/schema.ts';
import type { VoCacheEntry } from './vo-plan.ts';
import {
  manifestEntry,
  parseProcessArgs,
  pickRaw,
  trimArgs,
  upsertManifestText,
  VO_TRIM,
  voAssetId,
  voGroup,
} from './vo-process.ts';

const line: ScriptLine = {
  id: 'line:sample-sharda',
  speaker: 'sharda',
  chapter: 'any',
  hi: 'नमस्कार, कालाघाट।',
  en: 'Good evening, Kalaghat.',
  radio: false,
  use: 'Pipeline sample',
};

const ours: VoCacheEntry = {
  hash: 'h',
  file: 'sample-sharda.mp3',
  sha256: 'abc',
  chars: 17,
  voiceId: VOICES.sharda.voiceId,
  model: 'eleven_v4',
};

describe('ids and groups', () => {
  it('names the recording after the line', () => {
    expect(voAssetId('line:n1-broadcast-name-4')).toBe('vo/n1-broadcast-name-4');
  });

  it('keeps samples in dev and story lines in world-core', () => {
    expect(voGroup('line:sample-sharda')).toBe('dev');
    expect(voGroup('line:n1-riddle')).toBe('world-core');
  });
});

describe('picking the raw file', () => {
  it('uses our take when it is the only file', () => {
    expect(pickRaw({ 'sample-sharda.mp3': 'abc' }, ours)).toEqual({
      file: 'sample-sharda.mp3',
      owner: false,
    });
  });

  it('prefers an owner recording over our take', () => {
    expect(pickRaw({ 'sample-sharda.mp3': 'abc', 'sample-sharda.wav': 'w' }, ours)).toEqual({
      file: 'sample-sharda.wav',
      owner: true,
    });
    // An mp3 that isn't our take is the owner's.
    expect(pickRaw({ 'sample-sharda.mp3': 'other' }, ours)?.owner).toBe(true);
  });

  it('finds nothing to process without a raw file', () => {
    expect(pickRaw({}, ours)).toBeUndefined();
    expect(pickRaw({}, undefined)).toBeUndefined();
  });
});

describe('the trim', () => {
  it('trims both ends, keeping a breath, to bit-exact mono 48 kHz WAV', () => {
    const args = trimArgs('in.mp3', 'out.wav');
    const filter = args[args.indexOf('-af') + 1];
    expect(filter).toBe(
      `silenceremove=start_periods=1:start_threshold=${VO_TRIM.thresholdDb}dB:start_silence=${VO_TRIM.leadS},areverse,` +
        `silenceremove=start_periods=1:start_threshold=${VO_TRIM.thresholdDb}dB:start_silence=${VO_TRIM.tailS},areverse`,
    );
    expect(args.join(' ')).toContain('-ac 1 -ar 48000 -c:a pcm_s16le -map_metadata -1');
    expect(args).toContain('+bitexact');
    expect(args.at(-1)).toBe('out.wav');
  });
});

describe('the manifest entry', () => {
  it('passes the manifest schema, credited per ADR-0009', () => {
    const e = manifestEntry(line, VOICES.sharda, false);
    expect(assetEntrySchema.safeParse(e).success).toBe(true);
    expect(e).toMatchObject({
      id: 'vo/sample-sharda',
      source: 'elevenlabs',
      sourceId: 'line:sample-sharda',
      license: 'ElevenLabs',
      preset: 'vo',
      group: 'dev',
      title: 'Sharda: “Good evening, Kalaghat.”',
    });
    expect(e.attribution).toContain(VOICES.sharda.voiceName);
  });

  it('credits an owner recording as the owner’s own', () => {
    const e = manifestEntry(line, VOICES.sharda, true);
    expect(assetEntrySchema.safeParse(e).success).toBe(true);
    expect([e.license, e.author]).toEqual(['Own', 'Recorded by the owner']);
  });

  it('shortens a long subtitle in the title', () => {
    const long = manifestEntry({ ...line, en: 'x'.repeat(200) }, VOICES.sharda, false);
    expect(long.title.length).toBeLessThan(90);
    expect(long.title).toContain('…');
  });
});

describe('writing the manifest', () => {
  const manifest = readFileSync(MANIFEST_PATH, 'utf8');
  // A line the real manifest never holds (the sample line itself ships since M15.1's step A).
  const entry = manifestEntry({ ...line, id: 'line:test-upsert-fixture' }, VOICES.sharda, false);

  it('appends a new entry and leaves every other byte alone', () => {
    const next = upsertManifestText(manifest, [entry]);
    const close = manifest.lastIndexOf('\n  ]\n}');
    expect(next.startsWith(manifest.slice(0, close))).toBe(true);
    expect(next.endsWith('\n  ]\n}\n')).toBe(true);
    const parsed = parseManifest(JSON.parse(next));
    expect(parsed.assets.at(-1)?.id).toBe('vo/test-upsert-fixture');
  });

  it('replaces an entry in place and is idempotent', () => {
    const once = upsertManifestText(manifest, [entry]);
    expect(upsertManifestText(once, [entry])).toBe(once);
    const renamed = upsertManifestText(once, [{ ...entry, notes: 'changed' }]);
    expect(renamed).not.toBe(once);
    expect(renamed.length - once.length).toBe('changed'.length - entry.notes.length);
    expect(parseManifest(JSON.parse(renamed)).assets.at(-1)?.notes).toBe('changed');
  });

  it('writes into an empty assets array', () => {
    const empty = '{\n  "version": 1,\n  "assets": [\n  ]\n}\n';
    const next = upsertManifestText(empty, [entry]);
    expect(parseManifest(JSON.parse(next)).assets).toHaveLength(1);
  });
});

describe('arguments', () => {
  it('parses --only, --force and --no-build', () => {
    expect(parseProcessArgs([])).toEqual({ force: false, build: true });
    expect(parseProcessArgs(['--only', 'line:a', '--force', '--no-build'])).toEqual({
      only: ['line:a'],
      force: true,
      build: false,
    });
    expect(() => parseProcessArgs(['--bogus'])).toThrow(/unknown argument/);
  });
});
