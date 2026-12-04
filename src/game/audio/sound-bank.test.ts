import { ASSETS } from '@generated/assets';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createSoundBank } from './sound-bank';

const AUDIO_ID = Object.keys(ASSETS).find(
  (id) => (ASSETS as Record<string, { type: string }>)[id]?.type === 'audio',
);

describe('sound bank', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('tries a failed load again on the next load (P18.6: a network blip)', async () => {
    expect(AUDIO_ID).toBeDefined();
    const id = AUDIO_ID ?? '';
    let calls = 0;
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        calls += 1;
        if (calls === 1) throw new Error('offline');
        return new Response(new ArrayBuffer(8));
      }),
    );
    const buffer = { duration: 1 } as AudioBuffer;
    const context = { decodeAudioData: vi.fn(async () => buffer) } as unknown as BaseAudioContext;
    const bank = createSoundBank(context);
    await bank.load([id]);
    expect(bank.get(id)).toBeNull();
    expect(bank.failed).toBe(1);
    await bank.load([id]);
    expect(calls).toBe(2);
    expect(bank.get(id)).toBe(buffer);
    bank.dispose();
  });
});
