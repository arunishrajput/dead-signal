/**
 * Machines (P16.1): a telephone's bell, an engine idling and an engine dying, rendered once into
 * buffers like the calls (`calls.ts`). Placeholders until recordings replace them (the owner
 * prefers recorded sounds: ASSETS, M9.1). Loops (`ring`, `idle`) are exactly periodic: their last
 * sample runs into their first. Pure: the same rng state renders the same sound.
 */
import type { AudioRng } from './noise';
import { createNoiseState, nextUnit, nextWhite } from './noise';

/** The calls' peak (`calls.ts` PEAK), so content gains mean the same across kinds. */
const PEAK = 0.8;

const between = (rng: AudioRng, lo: number, hi: number): number => lo + (hi - lo) * nextUnit(rng);

function normalize(out: Float32Array): Float32Array {
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) * PEAK) / peak;
  return out;
}

/** A two-pole resonator ringing at `hz`, its amplitude falling to 1/e in `decayS`. */
type Mode = { c1: number; c2: number; y1: number; y2: number; gain: number };

function mode(hz: number, decayS: number, sr: number, gain = 1): Mode {
  const w = (2 * Math.PI * hz) / sr;
  const r = Math.exp(-1 / (decayS * sr));
  return { c1: 2 * r * Math.cos(w), c2: r * r, y1: 0, y2: 0, gain: gain * Math.sin(w) };
}

function ring(m: Mode, x: number): number {
  const y = x * m.gain + m.c1 * m.y1 - m.c2 * m.y2;
  m.y2 = m.y1;
  m.y1 = y;
  return y;
}

/** `length` samples of white noise, fixed: a loop reads the same noise every period. */
function noiseTable(rng: AudioRng, length: number): Float32Array {
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const out = new Float32Array(length);
  for (let i = 0; i < length; i++) out[i] = nextWhite(noise.rng);
  return out;
}

/**
 * Renders `periods` copies of a periodic signal (`sample(i)` the same for every copy) and keeps
 * the last: the earlier copies only fill the resonators' tails, so the kept one starts where it
 * ends (a seamless loop).
 */
function steadyLoop(length: number, periods: number, sample: (i: number) => number): Float32Array {
  const out = new Float32Array(length);
  for (let p = 0; p < periods; p++) {
    for (let i = 0; i < length; i++) {
      const y = sample(i);
      if (p === periods - 1) out[i] = y;
    }
  }
  return out;
}

/** Steel gong partials over the fundamental (a struck plate's inharmonic set). */
const GONG = [1, 2.76, 5.4, 8.93] as const;

/**
 * A 1980s rotary telephone's bell, ringing in India's double cadence (0.4 s on, 0.2 s off, 0.4 s
 * on, 2 s off): a clapper at the ringing current's 25 Hz striking two slightly detuned steel
 * gongs in turn, each strike a tick. One 3 s cycle, looped.
 */
export function renderPhoneRing(rng: AudioRng, sr: number): Float32Array {
  const cycleS = 3;
  const on: readonly (readonly [number, number])[] = [
    [0, 0.4],
    [0.6, 1],
  ];
  const strikeHz = 25;
  const f = [between(rng, 1080, 1160), between(rng, 1200, 1280)] as const;
  const gongs = f.map((f0) =>
    GONG.map((k, j) => mode(f0 * k, 0.32 / (1 + j * 0.9), sr, 1 / (1 + j))),
  );
  const length = Math.round(cycleS * sr);
  const noise = noiseTable(rng, length);
  const period = sr / strikeHz;
  return normalize(
    steadyLoop(length, 2, (i) => {
      const t = i / sr;
      const ringing = on.some(([a, b]) => t >= a && t < b);
      // A strike on the sample nearest each clapper beat, alternating gongs.
      const beat = Math.round(i / period);
      const struck = ringing && Math.round(beat * period) === i;
      const x = struck ? 1 : 0;
      let y = 0;
      for (let g = 0; g < gongs.length; g++) {
        const hit = struck && beat % 2 === g ? x : 0;
        for (const m of gongs[g] ?? []) y += ring(m, hit);
      }
      // The clapper's tick against the gong.
      const tick = struck ? 0.4 * (noise[i] ?? 0) : 0;
      return y + tick;
    }),
  );
}

/**
 * A parked diesel truck idling: a six-cylinder's firing at ~28 Hz (560 rpm), each firing a dull
 * thump through the block's resonances with a little knock, the beats a touch uneven. Loops.
 */
export function renderEngineIdle(rng: AudioRng, sr: number): Float32Array {
  const firingHz = between(rng, 26, 30);
  // An integral number of firings per loop, each with its own (repeating) weight.
  const firings = Math.round(2 * firingHz);
  const period = sr / firingHz;
  const length = Math.round(firings * period);
  const weights = Array.from({ length: firings }, () => between(rng, 0.65, 1));
  const knocks = Array.from({ length: firings }, () => between(rng, 0.2, 0.5));
  const block = [mode(62, 0.05, sr), mode(118, 0.04, sr, 0.7), mode(240, 0.025, sr, 0.4)];
  const knock = [mode(2300, 0.004, sr, 0.5), mode(3400, 0.003, sr, 0.3)];
  const rumble = mode(31, 0.12, sr, 0.8);
  const noise = noiseTable(rng, length);
  const burstS = 0.012;
  return normalize(
    steadyLoop(length, 3, (i) => {
      const n = Math.floor(i / period);
      const since = (i - n * period) / sr;
      const w = weights[n % firings] ?? 1;
      const env = since < burstS ? w * Math.exp(-since / (burstS / 4)) : 0;
      const x = env * (0.6 + 0.4 * (noise[i] ?? 0));
      let y = ring(rumble, x);
      for (const m of block) y += ring(m, x);
      const k = since < 0.003 ? (knocks[n % firings] ?? 0) * (noise[i] ?? 0) : 0;
      for (const m of knock) y += ring(m, k);
      return y;
    }),
  );
}

/**
 * An engine dying (the jeep at the barricade): a petrol four's idle at ~23 Hz stumbling, firings
 * missed more and more as it slows, a last shudder and the body's clunk. About 2.6 s, once.
 */
export function renderEngineStall(rng: AudioRng, sr: number): Float32Array {
  const lengthS = 2.6;
  const out = new Float32Array(Math.round(lengthS * sr));
  const block = [mode(80, 0.04, sr), mode(150, 0.03, sr, 0.6), mode(310, 0.02, sr, 0.35)];
  const clunk = [mode(55, 0.25, sr, 1.4), mode(190, 0.12, sr, 0.5)];
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  // The firing times: the rate falls from 23 Hz to ~6 Hz over 2 s; misses grow with time.
  const firings: number[] = [];
  let t = 0;
  while (t < 2.05) {
    const u = t / 2.05;
    const hz = 23 - 17 * u * u;
    t += 1 / hz;
    if (nextUnit(rng) > 0.08 + 0.55 * u) firings.push(t);
  }
  const clunkAt = 2.15;
  let next = 0;
  for (let i = 0; i < out.length; i++) {
    const s = i / sr;
    while (next < firings.length - 1 && (firings[next + 1] ?? 0) <= s) next++;
    const since = s - (firings[next] ?? -1);
    const fade = Math.max(0, 1 - s / 2.3);
    const env = since >= 0 && since < 0.014 ? fade * Math.exp(-since / 0.004) : 0;
    const x = env * (0.6 + 0.4 * nextWhite(noise.rng));
    let y = 0;
    for (const m of block) y += ring(m, x);
    const c = Math.abs(s - clunkAt) < 1 / sr ? 1 : 0;
    for (const m of clunk) y += ring(m, c);
    out[i] = y;
  }
  return normalize(out);
}

/**
 * A diesel engine coughing on the crank (P17.4: the station's generator): one heavy firing, a
 * thump through its block and a rattle of its tappets, the flywheel's whirr dying away. 0.7 s.
 */
export function renderEngineCough(rng: AudioRng, sr: number): Float32Array {
  const out = new Float32Array(Math.round(0.7 * sr));
  const block = [mode(48, 0.09, sr, 1.2), mode(96, 0.05, sr, 0.7), mode(210, 0.03, sr, 0.35)];
  const tappet = [mode(1900, 0.006, sr, 0.4), mode(2900, 0.004, sr, 0.25)];
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  for (let i = 0; i < out.length; i++) {
    const s = i / sr;
    const env = s < 0.03 ? Math.exp(-s / 0.008) : 0;
    const x = env * (0.6 + 0.4 * nextWhite(noise.rng));
    let y = 0;
    for (const m of block) y += ring(m, x);
    const tick = s > 0.05 && s < 0.4 && Math.sin(s * 2 * Math.PI * 22) > 0.97 ? 0.25 : 0;
    for (const m of tappet) y += ring(m, tick * nextWhite(noise.rng));
    // The flywheel's whirr, falling.
    y +=
      0.04 * Math.exp(-s / 0.35) * Math.sin(2 * Math.PI * (30 - 12 * s) * s) * nextWhite(noise.rng);
    out[i] = y;
  }
  return normalize(out);
}

/**
 * A transformer's hum (P16.3): magnetostriction at twice the mains' 50 Hz with its overtones and a
 * little rattle of the tank; 2 s, exactly periodic (an integral number of cycles).
 */
export function renderMainsHum(rng: AudioRng, sr: number): Float32Array {
  const length = 2 * sr;
  const out = new Float32Array(length);
  const harmonics: readonly (readonly [number, number])[] = [
    [100, 1],
    [200, 0.45],
    [300, 0.22],
    [400, 0.12],
    [50, 0.15],
  ];
  const phases = harmonics.map(() => nextUnit(rng) * 2 * Math.PI);
  for (let i = 0; i < length; i++) {
    const t = i / sr;
    let y = 0;
    harmonics.forEach(([hz, a], k) => {
      y += a * Math.sin(2 * Math.PI * hz * t + (phases[k] ?? 0));
    });
    // The tank's rattle: a soft clipped edge on the hum's peaks.
    out[i] = y + 0.15 * Math.sign(y) * Math.max(0, Math.abs(y) - 1.2);
  }
  return normalize(out);
}
