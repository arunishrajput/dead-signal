import { VOICE_LINES } from '@content/audio/voice-lines';
import { ASSETS } from '@generated/assets';
import { describe, expect, it } from 'vitest';
import { cuesAt, lineEndS } from './voice';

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

  it('every content line’s recording is a built asset', () => {
    for (const l of VOICE_LINES) expect(Object.hasOwn(ASSETS, l.asset), l.asset).toBe(true);
  });
});
