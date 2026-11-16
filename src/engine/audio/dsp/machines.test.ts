import { describe, expect, it } from 'vitest';
import { renderEngineIdle, renderEngineStall, renderMainsHum, renderPhoneRing } from './machines';
import { createAudioRng } from './noise';

const SR = 22050;

/** RMS of `x[from, to)`. */
function rms(x: Float32Array, from: number, to: number): number {
  let sum = 0;
  for (let i = from; i < to; i++) sum += (x[i] ?? 0) ** 2;
  return Math.sqrt(sum / Math.max(1, to - from));
}

/** The largest jump between neighbouring samples, relative to the signal's own largest step. */
function seamRatio(x: Float32Array): number {
  let step = 0;
  for (let i = 1; i < x.length; i++) step = Math.max(step, Math.abs((x[i] ?? 0) - (x[i - 1] ?? 0)));
  const seam = Math.abs((x[0] ?? 0) - (x[x.length - 1] ?? 0));
  return seam / step;
}

describe('the machines (P16.1)', () => {
  it("ring a telephone's double cadence: two bursts, then two seconds of quiet", () => {
    const x = renderPhoneRing(createAudioRng(7), SR);
    expect(x.length).toBe(3 * SR);
    const s = (t: number): number => Math.round(t * SR);
    const first = rms(x, s(0.05), s(0.35));
    const gap = rms(x, s(0.45), s(0.55));
    const second = rms(x, s(0.65), s(0.95));
    const quiet = rms(x, s(2.2), s(2.95));
    expect(first).toBeGreaterThan(0.05);
    expect(second).toBeGreaterThan(0.05);
    expect(gap).toBeLessThan(first);
    expect(quiet).toBeLessThan(first * 0.01);
    expect(seamRatio(x)).toBeLessThan(1);
  });

  it('idle in a seamless loop with the firing beat in the low end', () => {
    const x = renderEngineIdle(createAudioRng(3), SR);
    expect(x.length).toBeGreaterThan(1.8 * SR);
    expect(x.every(Number.isFinite)).toBe(true);
    expect(rms(x, 0, x.length)).toBeGreaterThan(0.05);
    // Exactly periodic: the end runs into the start no harder than any step inside.
    expect(seamRatio(x)).toBeLessThan(1);
  });

  it('stall: loud at first, slowing to nothing but the clunk', () => {
    const x = renderEngineStall(createAudioRng(5), SR);
    const s = (t: number): number => Math.round(t * SR);
    expect(rms(x, 0, s(0.5))).toBeGreaterThan(rms(x, s(1.6), s(2.1)));
    expect(rms(x, s(2.15), s(2.4))).toBeGreaterThan(rms(x, s(2.05), s(2.14)));
  });

  it('hum a transformer in a seamless 2 s loop', () => {
    const x = renderMainsHum(createAudioRng(2), SR);
    expect(x.length).toBe(2 * SR);
    expect(rms(x, 0, x.length)).toBeGreaterThan(0.1);
    expect(seamRatio(x)).toBeLessThan(1);
  });

  it('render the same sound from the same seed', () => {
    expect(renderPhoneRing(createAudioRng(1), SR)).toEqual(renderPhoneRing(createAudioRng(1), SR));
  });
});
