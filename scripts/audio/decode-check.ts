/// <reference lib="dom" />
/**
 * The audio container decision's test (P9.9a, ADR-0004): `node scripts/audio/decode-check.ts`
 * encodes test sounds exactly as the asset build does (`encodeAudio`: two-pass loudnorm, 48 kHz,
 * the presets' channels and bitrates) in both candidate formats, Opus in WebM and AAC in .m4a,
 * then decodes each with `decodeAudioData` in Playwright's Chromium, WebKit (Safari's engine) and
 * Firefox, and prints which decoded, with their length, rate and channels
 * (`test-results/audio-formats.json`). A 0.25 s sound checks the shortest SFX (footsteps) too.
 * `BROWSERS=webkit,…` picks some. Playwright's engines are close to the real browsers, not the
 * same: the owner confirms in real Safari and Firefox (MANUAL_SETUP).
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { BrowserType } from '@playwright/test';
import { chromium, firefox, webkit } from '@playwright/test';
import type { AudioFormat } from '../assets/presets.ts';
import { AUDIO_PRESETS } from '../assets/presets.ts';
import { AUDIO_EXTENSIONS, encodeAudio } from '../assets/tools.ts';

const dir = mkdtempSync(join(tmpdir(), 'ds-audio-'));
const SOURCES = {
  // A 1.5 s chord (sfx preset, mono) and a 4 s stereo noise bed (ambience preset).
  tone: ['-f', 'lavfi', '-i', 'sine=frequency=330:duration=1.5', '-af', 'volume=0.5'],
  bed: ['-f', 'lavfi', '-i', 'anoisesrc=color=pink:duration=4:amplitude=0.3', '-ac', '2'],
  // A footstep-length burst: loudness gating needs 400 ms blocks, so this is the edge case.
  click: ['-f', 'lavfi', '-i', 'anoisesrc=color=brown:duration=0.25:amplitude=0.6'],
} as const;
const PRESET_OF = { tone: 'sfx', bed: 'ambience', click: 'sfx' } as const;
const FORMATS: readonly AudioFormat[] = ['opus-webm', 'aac-m4a'];

const files: { name: string; format: AudioFormat; path: string; bytes: number }[] = [];
for (const [name, args] of Object.entries(SOURCES)) {
  const wav = join(dir, `${name}.wav`);
  execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args, wav]);
  for (const format of FORMATS) {
    const path = join(dir, `${name}.${AUDIO_EXTENSIONS[format]}`);
    encodeAudio(wav, path, AUDIO_PRESETS[PRESET_OF[name as keyof typeof SOURCES]], format);
    files.push({ name, format, path, bytes: readFileSync(path).length });
  }
}

const ENGINES: readonly (readonly [string, BrowserType, Record<string, unknown>])[] = [
  ['chromium', chromium, { channel: 'chromium' }],
  ['webkit', webkit, {}],
  ['firefox', firefox, {}],
];
const wanted = process.env.BROWSERS?.split(',');

type Result = {
  engine: string;
  version: string;
  file: string;
  format: AudioFormat;
  ok: boolean;
  durationS?: number;
  sampleRate?: number;
  channels?: number;
  error?: string;
};
const results: Result[] = [];
for (const [engine, type, options] of ENGINES) {
  if (wanted && !wanted.includes(engine)) continue;
  let browser: Awaited<ReturnType<BrowserType['launch']>>;
  try {
    browser = await type.launch(options);
  } catch (error) {
    console.log(`${engine}: did not launch (${String(error).split('\n')[0]})`);
    continue;
  }
  const page = await browser.newPage();
  await page.setContent('<!doctype html><title>decode</title>');
  for (const f of files) {
    const bytes = [...readFileSync(f.path)];
    const r = await page.evaluate(async (data) => {
      const ctx = new OfflineAudioContext(2, 48_000, 48_000);
      try {
        const buffer = await ctx.decodeAudioData(new Uint8Array(data).buffer);
        return {
          ok: true,
          durationS: buffer.duration,
          sampleRate: buffer.sampleRate,
          channels: buffer.numberOfChannels,
        };
      } catch (error) {
        return { ok: false, error: String(error) };
      }
    }, bytes);
    results.push({ engine, version: browser.version(), file: f.name, format: f.format, ...r });
  }
  await browser.close();
}

for (const r of results) {
  const what = r.ok
    ? `ok ${r.durationS?.toFixed(3)} s, ${r.sampleRate} Hz, ${r.channels} ch`
    : `FAILED ${r.error}`;
  console.log(`${r.engine} ${r.version}  ${r.file}.${AUDIO_EXTENSIONS[r.format]}  ${what}`);
}
for (const f of files) console.log(`size ${f.name}.${AUDIO_EXTENSIONS[f.format]}: ${f.bytes} B`);
mkdirSync('test-results', { recursive: true });
writeFileSync('test-results/audio-formats.json', JSON.stringify({ files, results }, null, 2));
