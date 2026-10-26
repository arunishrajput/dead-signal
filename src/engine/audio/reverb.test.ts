import { describe, expect, it } from 'vitest';
import { createAudioEngine } from './engine';
import type { FakeGain } from './fake-context';
import { createFakeHost, FakeAudioContext } from './fake-context';
import { createReverb } from './reverb';

const COMP = { thresholdDb: -12, kneeDb: 10, ratio: 2, attackS: 0.01, releaseS: 0.25 };

function setup() {
  const ctx = new FakeAudioContext();
  const engine = createAudioEngine<'sfx' | 'ambience'>({
    buses: ['sfx', 'ambience'],
    maxVoices: 4,
    fadeS: 0.08,
    stopFadeS: 0.02,
    volumeSmoothingS: 0.02,
    compressor: COMP,
    limiter: COMP,
    createContext: () => ctx.asContext(),
    host: createFakeHost(),
  });
  const reverb = createReverb(engine, {
    spaces: { open: { wet: 0.05 }, room: { wet: 0.3 } },
    initial: 'open',
    sends: { sfx: 0.8 },
    crossfadeS: 1.5,
  });
  return { ctx, engine, reverb };
}

describe('createReverb', () => {
  it('sends a bus post-fader into the reverb and returns each space into the master', () => {
    const { engine, reverb } = setup();
    const sfx = engine.buses.sfx as unknown as FakeGain;
    // The fader feeds its duck (first) and the send.
    const send = sfx.connections[1] as FakeGain | undefined;
    expect(send?.gain.value).toBe(0.8);
    expect(send?.connections).toContain(reverb.input);
    const ambience = engine.buses.ambience as unknown as FakeGain;
    expect(ambience.connections.length).toBe(1);
  });

  it('starts in the initial space and crossfades the inputs on select', () => {
    const { ctx, reverb } = setup();
    expect(reverb.current).toBe('open');
    expect(reverb.levels).toEqual({ open: 1, room: 0 });
    ctx.currentTime = 4;
    reverb.select('room');
    expect(reverb.current).toBe('room');
    expect(reverb.levels).toEqual({ open: 0, room: 1 });
    // The input gains (the reverb input's fan-out) ease over crossfadeS / 3 time constants.
    const input = reverb.input as unknown as FakeGain;
    const gains = input.connections as FakeGain[];
    const calls = gains.map((g) => g.gain.last('setTargetAtTime'));
    expect(calls).toEqual([
      ['setTargetAtTime', 0, 4, 0.5],
      ['setTargetAtTime', 1, 4, 0.5],
    ]);
  });

  it('marks a space ready when its impulse arrives', () => {
    const { reverb } = setup();
    expect(reverb.ready.room).toBe(false);
    reverb.setImpulse('room', {} as AudioBuffer);
    expect(reverb.ready.room).toBe(true);
  });
});
