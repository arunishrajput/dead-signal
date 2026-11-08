import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AudioEngine } from './engine';
import { createAudioEngine } from './engine';
import type { FakeGain } from './fake-context';
import { createFakeHost, FakeAudioContext } from './fake-context';

type Bus = 'music' | 'sfx';

const FADE_S = 0.08;
const COMP = { thresholdDb: -12, kneeDb: 10, ratio: 2, attackS: 0.01, releaseS: 0.25 };

function setup(options: { running?: boolean; maxVoices?: number } = {}) {
  const ctx = new FakeAudioContext();
  if (options.running) ctx.state = 'running';
  const host = createFakeHost();
  const engine: AudioEngine<Bus> = createAudioEngine<Bus>({
    buses: ['music', 'sfx'],
    maxVoices: options.maxVoices ?? 4,
    fadeS: FADE_S,
    stopFadeS: 0.02,
    volumeSmoothingS: 0.02,
    compressor: COMP,
    limiter: { ...COMP, thresholdDb: -1, ratio: 20 },
    createContext: () => ctx.asContext(),
    host,
  });
  // The fade is the gain node feeding the destination.
  const fade = ctx.gains.find((g) => g.connections.includes(ctx.destination)) as FakeGain;
  return { ctx, host, engine, fade };
}

/** Lets resolved promises' callbacks run. */
const flush = () => Promise.resolve().then(() => Promise.resolve());

const buffer = {} as AudioBuffer; // the fake source never reads it

describe('createAudioEngine lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('suspends a context that starts running while paused (no work while loading)', () => {
    const { ctx } = setup({ running: true });
    vi.advanceTimersByTime(200);
    expect(ctx.lifecycle).toEqual(['suspend']);
  });

  it('starts silent: the fade gain is 0 before anything plays', () => {
    const { fade } = setup({ running: true });
    expect(fade.gain.value).toBe(0);
  });

  it('resumes on unpause and fades in from silence', async () => {
    const { ctx, engine, fade } = setup();
    ctx.currentTime = 2;
    engine.setPaused(false);
    await flush();
    expect(ctx.state).toBe('running');
    expect(engine.unlocked).toBe(true);
    expect(fade.gain.last('setValueAtTime')).toEqual(['setValueAtTime', 0, 2]);
    expect(fade.gain.last('linearRampToValueAtTime')).toEqual([
      'linearRampToValueAtTime',
      1,
      2 + FADE_S,
    ]);
  });

  it('fades out completely before it suspends on pause (no click)', async () => {
    const { ctx, engine, fade } = setup();
    engine.setPaused(false);
    await flush();
    ctx.currentTime = 5;
    engine.setPaused(true);
    expect(fade.gain.last('linearRampToValueAtTime')).toEqual([
      'linearRampToValueAtTime',
      0,
      5 + FADE_S,
    ]);
    expect(ctx.lifecycle).not.toContain('suspend');
    vi.advanceTimersByTime(FADE_S * 1000);
    expect(ctx.lifecycle).not.toContain('suspend');
    vi.advanceTimersByTime(40);
    expect(ctx.lifecycle).toContain('suspend');
    expect(ctx.state).toBe('suspended');
  });

  it('a quick pause and resume cancels the suspend and fades back up', async () => {
    const { ctx, engine, fade } = setup();
    engine.setPaused(false);
    await flush();
    engine.setPaused(true);
    vi.advanceTimersByTime(20);
    engine.setPaused(false);
    vi.advanceTimersByTime(500);
    expect(ctx.lifecycle).not.toContain('suspend');
    expect(fade.gain.last('linearRampToValueAtTime')?.[1]).toBe(1);
  });

  it('waits for a gesture when the browser refuses to start it', async () => {
    const { ctx, host, engine, fade } = setup();
    ctx.allowResume = false;
    engine.setPaused(false);
    await flush();
    expect(ctx.state).toBe('suspended');
    expect(engine.unlocked).toBe(false);
    ctx.grant();
    host.window.dispatchEvent(new Event('pointerdown'));
    await flush();
    expect(ctx.state).toBe('running');
    expect(fade.gain.last('linearRampToValueAtTime')?.[1]).toBe(1);
  });

  it('ignores gestures while paused', async () => {
    const { ctx, host } = setup();
    host.window.dispatchEvent(new Event('keydown'));
    await flush();
    expect(ctx.lifecycle).toEqual([]);
  });

  it('suspends while the tab is hidden or the window blurred, and comes back', async () => {
    const { ctx, host, engine } = setup();
    engine.setPaused(false);
    await flush();
    host.document.hidden = true;
    host.document.dispatchEvent(new Event('visibilitychange'));
    expect(engine.active).toBe(false);
    vi.advanceTimersByTime(200);
    expect(ctx.state).toBe('suspended');
    host.document.hidden = false;
    host.document.dispatchEvent(new Event('visibilitychange'));
    await flush();
    expect(ctx.state).toBe('running');

    host.window.dispatchEvent(new Event('blur'));
    vi.advanceTimersByTime(200);
    expect(ctx.state).toBe('suspended');
    host.window.dispatchEvent(new Event('focus'));
    await flush();
    expect(ctx.state).toBe('running');
  });

  it('drops the fade to 0 when stopped from outside, so the next resume fades in', async () => {
    const { ctx, engine, fade } = setup();
    engine.setPaused(false);
    await flush();
    ctx.currentTime = 7;
    ctx.setState('interrupted' as AudioContextState);
    expect(fade.gain.last('setValueAtTime')).toEqual(['setValueAtTime', 0, 7]);
  });

  it('dispose closes the context and removes its listeners', async () => {
    const { ctx, host, engine } = setup();
    engine.dispose();
    host.window.dispatchEvent(new Event('pointerdown'));
    engine.setPaused(false);
    await flush();
    expect(ctx.lifecycle).toEqual(['close']);
  });
});

describe('createAudioEngine buses and voices', () => {
  it('eases a volume change on its bus, clamped to 0–1', () => {
    const { ctx, engine } = setup();
    ctx.currentTime = 1;
    engine.setVolume('music', 1.7);
    expect(engine.buses.music.gain).toMatchObject({ value: 1 });
    engine.setVolume('sfx', 0.25);
    const call = (engine.buses.sfx.gain as unknown as FakeGain['gain']).last('setTargetAtTime');
    expect(call).toEqual(['setTargetAtTime', 0.25, 1, 0.02]);
  });

  it('ducks a bus apart from its volume, easing, and releases it', () => {
    const { ctx, engine } = setup();
    ctx.currentTime = 2;
    engine.setDuck('music', 0.3, 0.1);
    expect(engine.ducks).toEqual({ music: 0.3, sfx: 1 });
    const fader = engine.buses.music as unknown as FakeGain;
    const duck = fader.connections[0] as FakeGain;
    expect(duck.gain.last('setTargetAtTime')).toEqual(['setTargetAtTime', 0.3, 2, 0.1]);
    expect(duck.connections[0]).toBe(engine.master);
    engine.setDuck('music', 1, 0.5);
    expect(duck.gain.last('setTargetAtTime')?.[1]).toBe(1);
  });

  it('plays a buffer through a gain into its bus', () => {
    const { ctx, engine } = setup();
    ctx.currentTime = 3;
    const voice = engine.play(buffer, { bus: 'sfx', priority: 1, gain: 0.5, rate: 1.1 });
    expect(voice?.playing).toBe(true);
    const source = ctx.sources[0];
    expect(source?.startedAt).toBe(3);
    expect(source?.playbackRate.value).toBe(1.1);
    const gain = source?.connections[0] as FakeGain;
    expect(gain.gain.value).toBe(0.5);
    expect(gain.connections[0]).toBe(engine.buses.sfx);
    expect(engine.voiceCount).toBe(1);
  });

  it('frees the voice when it ends', () => {
    const { ctx, engine } = setup();
    let ended = 0;
    const voice = engine.play(buffer, { bus: 'sfx', priority: 1, onEnded: () => ended++ });
    ctx.sources[0]?.end();
    expect(voice?.playing).toBe(false);
    expect(engine.voiceCount).toBe(0);
    expect(ended).toBe(1);
  });

  it('steals the lowest-priority voice with a short fade, and refuses lower ones when full', () => {
    const { ctx, engine } = setup({ maxVoices: 2 });
    ctx.currentTime = 1;
    const ambience = engine.play(buffer, { bus: 'sfx', priority: 1 });
    engine.play(buffer, { bus: 'sfx', priority: 5 });
    const step = engine.play(buffer, { bus: 'sfx', priority: 3 });
    expect(step?.playing).toBe(true);
    expect(ambience?.playing).toBe(true); // still fading out until its source ends
    const stolenSource = ctx.sources[0];
    expect(stolenSource?.stoppedAt).toBeCloseTo(1.02);
    const stolenGain = stolenSource?.connections[0] as FakeGain;
    expect(stolenGain.gain.last('linearRampToValueAtTime')).toEqual([
      'linearRampToValueAtTime',
      0,
      1.02,
    ]);
    expect(engine.voiceCount).toBe(2);
    expect(engine.play(buffer, { bus: 'sfx', priority: 0 })).toBeNull();
    expect(engine.stats).toEqual({ played: 3, stolen: 1, refused: 1 });
  });

  it('meters a bus as RMS and peak in dBFS', () => {
    const { engine } = setup();
    expect(engine.meter('sfx').rmsDb).toBe(Number.NEGATIVE_INFINITY);
  });
});

describe('createAudioEngine muffle (covered ears)', () => {
  it('starts open and sweeps the master low-pass and level toward the muffled setting', () => {
    const { ctx, engine } = setup({ running: true });
    const filter = ctx.filters[0];
    if (!filter) throw new Error('no muffle filter');
    expect(filter.type).toBe('lowpass');
    expect(filter.frequency.value).toBe(20_000);
    expect(engine.muffle).toBe(0);
    engine.setMuffle(1, 0.1);
    expect(engine.muffle).toBe(1);
    const last = filter.frequency.calls.at(-1);
    expect(last?.[0]).toBe('setTargetAtTime');
    expect(last?.[1]).toBeCloseTo(500, 6);
    engine.setMuffle(0, 0.1);
    expect(filter.frequency.calls.at(-1)?.[1]).toBeCloseTo(20_000, 6);
    // Out of range clamps.
    engine.setMuffle(3, 0.1);
    expect(engine.muffle).toBe(1);
  });
});
