import { describe, expect, it } from 'vitest';
import { createDroneState, harmonicLevel, processDrone } from './drone';
import { createFrogsState, processFrogs } from './frogs';
import { createHeartbeatState, processHeartbeat, triggerBeat } from './heartbeat';
import { createInsectsState, processInsects } from './insects';
import { createCrackleState, nextCrackle } from './noise';
import { createRainState, processRain } from './rain';
import { createWaterState, processWater } from './water';

const SR = 48_000;
const BLOCK = 128;

const rms = (x: Float32Array): number => {
  let s = 0;
  for (const v of x) s += v * v;
  return Math.sqrt(s / x.length);
};
const finite = (x: Float32Array): boolean => x.every((v) => Number.isFinite(v));
const peakOf = (x: Float32Array): number => {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p;
};

/** Power per bin (0 … N/2) of `frame` under a Hann window: a plain DFT, test-sized. */
function powerSpectrum(frame: Float32Array): Float64Array {
  const n = frame.length;
  const power = new Float64Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) {
    let re = 0;
    let im = 0;
    for (let i = 0; i < n; i++) {
      const x = (frame[i] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n));
      re += x * Math.cos((2 * Math.PI * k * i) / n);
      im -= x * Math.sin((2 * Math.PI * k * i) / n);
    }
    power[k] = re * re + im * im;
  }
  return power;
}

/** Runs a stereo block processor for `seconds` and returns the left channel. */
function render(
  seconds: number,
  block: (l: Float32Array, r: Float32Array) => void,
): { readonly left: Float32Array; readonly right: Float32Array } {
  const frames = Math.round((seconds * SR) / BLOCK) * BLOCK;
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  const l = new Float32Array(BLOCK);
  const r = new Float32Array(BLOCK);
  for (let i = 0; i < frames; i += BLOCK) {
    block(l, r);
    left.set(l, i);
    right.set(r, i);
  }
  return { left, right };
}

describe('processRain', () => {
  const level = (intensity: number, hardness = 0) => {
    const s = createRainState(5, SR);
    return rms(render(1, (l, r) => processRain(s, l, r, BLOCK, intensity, hardness)).left);
  };

  it('is silent when dry', () => {
    expect(level(0)).toBe(0);
  });

  it('gets louder with the intensity, a drizzle well under a storm', () => {
    const drizzle = level(0.2);
    const rain = level(0.6);
    const storm = level(1);
    expect(drizzle).toBeGreaterThan(0);
    expect(rain).toBeGreaterThan(drizzle * 1.8);
    expect(storm).toBeGreaterThan(rain * 1.2);
    expect(storm).toBeLessThan(1);
  });

  it('drops at once when the rain fades in from nothing (no stale wait from a tiny rate)', () => {
    const s = createRainState(5, SR);
    const out = new Float32Array(BLOCK);
    // A long dry spell, then a few blocks at a vanishing intensity.
    for (let i = 0; i < 100; i++) processRain(s, out, out, BLOCK, 0, 0);
    for (let i = 0; i < 10; i++) processRain(s, out, out, BLOCK, 1e-4, 0);
    const steady = createRainState(5, SR);
    const a = render(1, (l, r) => processRain(s, l, r, BLOCK, 1, 0)).left;
    const b = render(1, (l, r) => processRain(steady, l, r, BLOCK, 1, 0)).left;
    expect(rms(a)).toBeGreaterThan(rms(b) * 0.8);
  });

  it('is stereo (decorrelated channels) and finite', () => {
    const s = createRainState(9, SR);
    const { left, right } = render(0.5, (l, r) => processRain(s, l, r, BLOCK, 0.8, 0.5));
    expect(finite(left) && finite(right)).toBe(true);
    let dot = 0;
    for (let i = 0; i < left.length; i++) dot += (left[i] ?? 0) * (right[i] ?? 0);
    const corr = dot / left.length / (rms(left) * rms(right));
    // Uniform constant-power pans correlate at 2/π ≈ 0.64; the bed's channels not at all.
    expect(Math.abs(corr)).toBeLessThan(0.8);
  });

  // A sparse rain: the wash far under the drops, one drop at a time.
  const sparse = (hardness: number, seconds = 1) => {
    const s = createRainState(3, SR);
    return render(seconds, (l, r) => processRain(s, l, r, BLOCK, 0.05, hardness)).left;
  };
  const FRAME = 1024;
  const dropFrames = (x: Float32Array): Float32Array[] => {
    const frames: Float32Array[] = [];
    for (let o = 0; o + FRAME <= x.length; o += FRAME) frames.push(x.subarray(o, o + FRAME));
    const loudest = Math.max(...frames.map(rms));
    return frames.filter((f) => rms(f) > loudest * 0.05);
  };

  it('drops are taps of noise, not pitched rings (they rang like glass)', () => {
    // A ring's energy sits in a third of an octave round its peak; a broad tap spreads it out.
    const concentration = (frame: Float32Array): number => {
      const p = powerSpectrum(frame);
      let peak = 1;
      for (let k = 1; k < p.length; k++) if ((p[k] ?? 0) > (p[peak] ?? 0)) peak = k;
      let near = 0;
      let all = 0;
      for (let k = 1; k < p.length; k++) {
        all += p[k] ?? 0;
        if (k >= peak / 2 ** (1 / 6) && k <= peak * 2 ** (1 / 6)) near += p[k] ?? 0;
      }
      return near / all;
    };
    for (const hardness of [0, 1]) {
      const c = dropFrames(sparse(hardness, 2))
        .map(concentration)
        .sort((a, b) => a - b);
      // Measured: the old rings held 0.96 of their energy there, the taps 0.23 (leaves) to 0.30 (tin).
      expect(c.length).toBeGreaterThanOrEqual(3);
      expect(c[c.length >> 1]).toBeLessThan(0.45);
    }
  });

  it('a steady rain is a broad wash: no octave from 500 Hz to 4 kHz stands out', () => {
    const s = createRainState(4, SR);
    const { left } = render(0.25, (l, r) => processRain(s, l, r, BLOCK, 0.6, 0.15));
    const power = new Float64Array(FRAME / 2 + 1);
    for (let o = 0; o + FRAME <= left.length; o += FRAME) {
      const p = powerSpectrum(left.subarray(o, o + FRAME));
      for (let k = 0; k < p.length; k++) power[k] = (power[k] ?? 0) + (p[k] ?? 0);
    }
    const octave = (hz: number): number => {
      let sum = 0;
      for (let k = 0; k < power.length; k++) {
        const f = (k * SR) / FRAME;
        if (f >= hz / Math.SQRT2 && f < hz * Math.SQRT2) sum += power[k] ?? 0;
      }
      return 10 * Math.log10(sum);
    };
    const bands = [500, 1000, 2000, 4000].map(octave);
    expect(Math.max(...bands) - Math.min(...bands)).toBeLessThan(10);
  });

  it('tin taps are brighter and last longer than leaves', () => {
    const centroid = (x: Float32Array): number => {
      let num = 0;
      let den = 0;
      for (const f of dropFrames(x)) {
        const p = powerSpectrum(f);
        for (let k = 1; k < p.length; k++) {
          num += k * (p[k] ?? 0);
          den += p[k] ?? 0;
        }
      }
      return ((num / den) * SR) / FRAME;
    };
    // How long drops stay above a floor (the wash far under it).
    const sustain = (x: Float32Array) => x.filter((v) => Math.abs(v) > 0.002).length;
    const leaves = sparse(0);
    const tin = sparse(1);
    expect(centroid(tin)).toBeGreaterThan(centroid(leaves) * 1.4);
    expect(sustain(tin)).toBeGreaterThan(sustain(leaves) * 1.5);
  });
});

describe('processHeartbeat', () => {
  it('is silent until a beat, thumps, and dies away', () => {
    const s = createHeartbeatState(1, SR);
    const out = new Float32Array(BLOCK);
    processHeartbeat(s, out, BLOCK);
    expect(rms(out)).toBe(0);
    triggerBeat(s, 'lub', 1);
    const beat = new Float32Array(SR);
    for (let i = 0; i < SR; i += BLOCK) {
      processHeartbeat(s, out, BLOCK);
      beat.set(out.subarray(0, Math.min(BLOCK, SR - i)), i);
    }
    const first = rms(beat.subarray(0, SR / 10));
    const late = rms(beat.subarray(SR / 2));
    expect(first).toBeGreaterThan(0.1);
    expect(late).toBeLessThan(first / 100);
    // Starts at zero: no click on the beat's first sample.
    expect(Math.abs(beat[0] ?? 1)).toBeLessThan(0.02);
  });

  it('makes a dub quieter than a lub', () => {
    const peak = (kind: 'lub' | 'dub') => {
      const s = createHeartbeatState(1, SR);
      triggerBeat(s, kind, 1);
      const out = new Float32Array(SR / 4);
      processHeartbeat(s, out, out.length);
      return peakOf(out);
    };
    expect(peak('dub')).toBeLessThan(peak('lub'));
  });
});

describe('processDrone', () => {
  it('sounds after the first pluck and stays bounded', () => {
    const s = createDroneState(2, SR);
    const { left, right } = render(5, (l, r) => processDrone(s, l, r, BLOCK, 110, 0, 0.6));
    expect(finite(left) && finite(right)).toBe(true);
    expect(rms(left)).toBeGreaterThan(0.01);
    expect(peakOf(left)).toBeLessThan(1);
  });

  it('sweeps its brightness up the harmonics after a pluck (jawari)', () => {
    expect(harmonicLevel(9, 2.2, 1)).toBeGreaterThan(harmonicLevel(9, 0.05, 1));
    expect(harmonicLevel(3, 0.1, 1)).toBeGreaterThan(harmonicLevel(3, 2.2, 1));
  });

  it('detunes: a soured drone differs from the in-tune one', () => {
    const a = createDroneState(4, SR);
    const b = createDroneState(4, SR);
    const tuned = render(4, (l, r) => processDrone(a, l, r, BLOCK, 110, 0, 0.5)).left;
    const sour = render(4, (l, r) => processDrone(b, l, r, BLOCK, 110, 1, 0.5)).left;
    let diff = 0;
    for (let i = 0; i < tuned.length; i++) diff += Math.abs((tuned[i] ?? 0) - (sour[i] ?? 0));
    expect(diff / tuned.length).toBeGreaterThan(rms(tuned) * 0.2);
  });
});

describe('nextCrackle', () => {
  it('pops at about the asked rate and is silent at zero', () => {
    const c = createCrackleState(1, SR);
    let pops = 0;
    let prev = 0;
    for (let i = 0; i < SR * 4; i++) {
      const level = c.level;
      nextCrackle(c, 20, SR);
      if (c.level > level + 0.2 && prev === 0) pops++;
      prev = c.level > 0.05 ? 1 : 0;
    }
    expect(pops).toBeGreaterThan(40);
    expect(pops).toBeLessThan(120);
    const quiet = createCrackleState(1, SR);
    let sum = 0;
    for (let i = 0; i < SR; i++) sum += Math.abs(nextCrackle(quiet, 0, SR));
    expect(sum).toBe(0);
  });
});

describe('beds (insects, frogs, water)', () => {
  const beds = [
    ['insects', createInsectsState, processInsects, 6],
    ['frogs', createFrogsState, processFrogs, 15],
    ['water', createWaterState, processWater, 3],
  ] as const;

  for (const [name, create, process, seconds] of beds) {
    it(`${name}: silent at 0, sounding and bounded at 1`, () => {
      const quiet = create(1, SR);
      const none = render(1, (l, r) => process(quiet as never, l, r, BLOCK, 0)).left;
      // Water still trickles at flow 0 (a little rush); the creatures are silent.
      if (name !== 'water') expect(rms(none)).toBe(0);
      const s = create(1, SR);
      const { left, right } = render(seconds, (l, r) => process(s as never, l, r, BLOCK, 1));
      expect(finite(left) && finite(right)).toBe(true);
      expect(rms(left)).toBeGreaterThan(0.001);
      expect(peakOf(left)).toBeLessThan(1);
    });
  }

  it('wakes more insects with density', () => {
    const level = (d: number) => {
      const s = createInsectsState(3, SR);
      return rms(render(4, (l, r) => processInsects(s, l, r, BLOCK, d)).left);
    };
    expect(level(1)).toBeGreaterThan(level(0.3));
  });

  it('a torrent is louder than a trickle', () => {
    const level = (f: number) => {
      const s = createWaterState(3, SR);
      return rms(render(2, (l, r) => processWater(s, l, r, BLOCK, f)).left);
    };
    expect(level(1)).toBeGreaterThan(level(0.1) * 1.5);
  });
});
