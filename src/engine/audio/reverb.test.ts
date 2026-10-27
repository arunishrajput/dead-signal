import { describe, expect, it, vi } from 'vitest';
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

  it('starts in the initial space, crossfades the inputs on select, then stops feeding the old', () => {
    vi.useFakeTimers();
    const { ctx, reverb } = setup();
    const input = reverb.input as unknown as FakeGain;
    // Only the initial space is fed.
    expect(input.connections.length).toBe(1);
    const open = input.connections[0] as FakeGain;
    expect(reverb.current).toBe('open');
    expect(reverb.levels).toEqual({ open: 1, room: 0 });
    ctx.currentTime = 4;
    reverb.select('room');
    expect(reverb.current).toBe('room');
    expect(reverb.levels).toEqual({ open: 0, room: 1 });
    expect(input.connections.length).toBe(2);
    const room = input.connections[1] as FakeGain;
    // The input gains ease over crossfadeS / 3 time constants.
    expect(open.gain.last('setTargetAtTime')).toEqual(['setTargetAtTime', 0, 4, 0.5]);
    expect(room.gain.last('setTargetAtTime')).toEqual(['setTargetAtTime', 1, 4, 0.5]);
    // Five time constants on, the old space is no longer fed (its convolver can idle).
    vi.advanceTimersByTime(2600);
    expect(input.connections).toEqual([room]);
    vi.useRealTimers();
  });

  it('keeps a space fed when it is chosen again before its fade-out ends', () => {
    vi.useFakeTimers();
    const { reverb } = setup();
    const input = reverb.input as unknown as FakeGain;
    reverb.select('room');
    vi.advanceTimersByTime(500);
    reverb.select('open');
    vi.advanceTimersByTime(5000);
    expect(input.connections.length).toBe(1);
    expect(reverb.current).toBe('open');
    vi.useRealTimers();
  });

  it('marks a space ready when its impulse arrives', () => {
    const { reverb } = setup();
    expect(reverb.ready.room).toBe(false);
    reverb.setImpulse('room', {} as AudioBuffer);
    expect(reverb.ready.room).toBe(true);
  });
});
