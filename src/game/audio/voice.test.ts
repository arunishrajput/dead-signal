import { VOICE_SCRIPT } from '@content/audio/script';
import { VOICE_LINES } from '@content/audio/voice-lines';
import { NISHI_TUNING } from '@content/tuning/nishi';
import { ASSETS } from '@generated/assets';
import { describe, expect, it } from 'vitest';
import { placeholderSamples, placeholderSeconds, speakerPitch } from './placeholder-voice';
import { cuesAt, lineEndS, subtitlesAt, voiceReleases } from './voice';

const line = {
  id: 'line:x',
  asset: 'vo/x-01',
  speaker: 'voice',
  cues: [
    { fromS: 0, untilS: 1.2, text: 'test-hurry-up' },
    { fromS: 1, untilS: 2.5, text: 'test-backup' },
  ],
};

describe('voice lines', () => {
  it('shows the cues whose window holds the time', () => {
    expect(cuesAt(line, 0.5).map((c) => c.text)).toEqual(['test-hurry-up']);
    expect(cuesAt(line, 1.1).length).toBe(2);
    expect(cuesAt(line, 2.5)).toEqual([]);
    expect(cuesAt(line, -0.1)).toEqual([]);
  });

  it('ends when its last cue does', () => {
    expect(lineEndS(line)).toBe(2.5);
  });

  it('the test lines’ recordings are built; the script’s are vo/<slug>, built or still to come', () => {
    const script = new Set(VOICE_SCRIPT.map((l) => l.id));
    for (const l of VOICE_LINES) {
      if (script.has(l.id)) expect(l.asset).toBe(`vo/${l.id.slice(5)}`);
      else expect(Object.hasOwn(ASSETS, l.asset), l.asset).toBe(true);
    }
    expect(new Set(VOICE_LINES.map((l) => l.id)).size).toBe(VOICE_LINES.length);
  });

  it('every line the game names exists (the Nishi’s calls)', () => {
    const ids = new Set(VOICE_LINES.map((l) => l.id));
    for (const voice of Object.values(NISHI_TUNING.lines)) {
      for (const id of voice) expect(ids.has(id), id).toBe(true);
    }
  });

  it('a whole-line subtitle shows while the line plays and lingers', () => {
    const whole = { id: 'line:y', asset: 'vo/y', speaker: 'sharda', cues: [], subtitle: 'Vikram…' };
    expect(subtitlesAt(whole, 0.2, 2)).toEqual(['Vikram…']);
    expect(subtitlesAt(whole, 2.1, 2)).toEqual([]);
    expect(subtitlesAt(line, 0.5, 2.5)).toEqual(['Hurry up.']);
    expect(lineEndS(whole)).toBe(0);
  });
});

describe('placeholder voices (P15.8b)', () => {
  it('last about as long as the subtitle takes to say, within bounds', () => {
    expect(placeholderSeconds('Vikram…')).toBeCloseTo(1.2);
    expect(placeholderSeconds('x'.repeat(60))).toBeCloseTo(0.7 + 60 * 0.055);
    expect(placeholderSeconds('x'.repeat(500))).toBe(9);
  });

  it('are deterministic per line, quiet, and in the speaker’s register', () => {
    const a = placeholderSamples('line:a', 'Namaskar, Kalaghat. It is midnight.', 'vetala', 48_000);
    const b = placeholderSamples('line:a', 'Namaskar, Kalaghat. It is midnight.', 'vetala', 48_000);
    expect(a).toEqual(b);
    let peak = 0;
    let energy = 0;
    for (const v of a) {
      peak = Math.max(peak, Math.abs(v));
      energy += v * v;
    }
    expect(peak).toBeLessThanOrEqual(0.12 + 1e-6);
    expect(energy).toBeGreaterThan(10);
    expect(speakerPitch('bhola')).toBeLessThan(speakerPitch('sharda'));
    expect(speakerPitch('child-vikram')).toBeGreaterThan(speakerPitch('sharda'));
  });
});

describe('kept recordings (P17 close)', () => {
  const kept = new Map([
    ['vo/a', 100],
    ['vo/b', 120],
    ['vo/c', 90],
  ]);
  it('keeps everything within the cap', () => {
    expect(voiceReleases(kept, 310, () => false)).toEqual([]);
  });
  it('releases the least recently played until within the cap', () => {
    expect(voiceReleases(kept, 300, () => false)).toEqual(['vo/a']);
    expect(voiceReleases(kept, 150, () => false)).toEqual(['vo/a', 'vo/b']);
  });
  it('never releases a line still playing', () => {
    expect(voiceReleases(kept, 150, (id) => id === 'vo/a')).toEqual(['vo/b', 'vo/c']);
  });
});
