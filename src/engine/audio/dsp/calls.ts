/**
 * One-shot synths (P9.4): animal calls, creaks and thunder rendered once into buffers (a few
 * variants each at load) and played on spatial emitters. Each returns mono samples normalized to
 * a peak of `PEAK`. Pure: the same rng state renders the same sound.
 */
import type { ImpulseSpec } from './impulse';
import {
  renderEngineCough,
  renderEngineIdle,
  renderEngineStall,
  renderMainsHum,
  renderPhoneRing,
} from './machines';
import { renderMusicBox, renderStingerHit, renderStingerRise } from './music';
import type { AudioRng } from './noise';
import { createAudioRng, createNoiseState, nextBrown, nextUnit, nextWhite } from './noise';

/** Every render's peak, so content gains mean the same across kinds. */
export const PEAK = 0.8;

const between = (rng: AudioRng, lo: number, hi: number): number => lo + (hi - lo) * nextUnit(rng);

function normalize(out: Float32Array): Float32Array {
  let peak = 0;
  for (const x of out) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = 0; i < out.length; i++) out[i] = ((out[i] ?? 0) * PEAK) / peak;
  return out;
}

/** A two-pole resonator (bandpass-ish), stateful, for formants and bodies. */
type Resonator = { c1: number; c2: number; gain: number; y1: number; y2: number };

function resonator(hz: number, radius: number, sr: number): Resonator {
  const w = (2 * Math.PI * hz) / sr;
  return { c1: 2 * radius * Math.cos(w), c2: radius * radius, gain: Math.sin(w), y1: 0, y2: 0 };
}

function resonate(r: Resonator, x: number): number {
  const y = x * r.gain + r.c1 * r.y1 - r.c2 * r.y2;
  r.y2 = r.y1;
  r.y1 = y;
  return y;
}

/** Smooth attack and release envelope at `t` within a note of `length`, s. */
function note(t: number, length: number, attackS: number, releaseS: number): number {
  if (t < 0 || t > length) return 0;
  const a = Math.min(1, t / attackS);
  const r = Math.min(1, (length - t) / releaseS);
  return Math.sin((Math.PI / 2) * a) * Math.sin((Math.PI / 2) * r);
}

/**
 * An owl (a brown wood owl's "hoo … hoo-hoo"): low hoots with a slight rise and fall in pitch,
 * soft harmonics and breath.
 */
export function renderOwl(rng: AudioRng, sr: number): Float32Array {
  const f0 = between(rng, 290, 380);
  const hoots = [0, between(rng, 0.55, 0.75)];
  const third = hoots[1] ?? 0.6;
  hoots.push(third + between(rng, 0.25, 0.35));
  const hootS = between(rng, 0.28, 0.4);
  const out = new Float32Array(Math.ceil((third + 0.4 + hootS + 0.2) * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const breath = resonator(f0 * 2, 0.995, sr);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let y = 0;
    let env = 0;
    let bend = 1;
    for (const start of hoots) {
      const e = note(t - start, hootS, 0.06, 0.15);
      if (e > env) {
        env = e;
        const u = (t - start) / hootS;
        // Up 4 % into the hoot, down 8 % by its end.
        bend = 1 + 0.04 * Math.sin(Math.PI * Math.min(1, u * 1.6)) - 0.08 * u * u;
      }
    }
    phase += (f0 * bend) / sr;
    phase -= Math.floor(phase);
    const s = Math.sin(2 * Math.PI * phase);
    y = env * (s + 0.25 * Math.sin(4 * Math.PI * phase) + 0.08 * Math.sin(6 * Math.PI * phase));
    y += env * 0.25 * resonate(breath, nextWhite(noise.rng));
    out[i] = y;
  }
  return normalize(out);
}

/**
 * Jackals (an Indian jackal pack's wail): 2–4 voices, each rising into a long, wavering howl
 * and breaking into falling yips, staggered so they overlap.
 */
export function renderJackals(rng: AudioRng, sr: number): Float32Array {
  const voices = 2 + Math.floor(nextUnit(rng) * 3);
  const lengthS = 4.2;
  const out = new Float32Array(Math.ceil(lengthS * sr));
  for (let v = 0; v < voices; v++) {
    const start = v === 0 ? 0 : between(rng, 0.2, 1.1);
    const low = between(rng, 420, 560);
    const high = between(rng, 880, 1150);
    const howlS = between(rng, 1.1, 1.8);
    const yips = 3 + Math.floor(nextUnit(rng) * 4);
    const gain = v === 0 ? 1 : between(rng, 0.45, 0.8);
    const vibHz = between(rng, 5, 7);
    const f1 = resonator(between(rng, 1100, 1500), 0.97, sr);
    const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
    let phase = 0;
    for (let i = 0; i < out.length; i++) {
      const t = i / sr - start;
      if (t < 0) continue;
      let hz = 0;
      let env = 0;
      if (t < howlS) {
        // Rise over the first third, hold with a widening waver, sag at the end.
        const u = t / howlS;
        const rise = Math.min(1, u * 3);
        hz = low + (high - low) * Math.sin((Math.PI / 2) * rise) - 60 * u * u;
        hz *= 1 + 0.03 * u * Math.sin(2 * Math.PI * vibHz * t);
        env = note(t, howlS, 0.15, 0.2);
      } else {
        const y = (t - howlS) / 0.17;
        const k = Math.floor(y);
        if (k < yips) {
          const into = y - k;
          hz = high * (0.95 - 0.06 * k) * (1 - 0.25 * into);
          env = note(into * 0.17, 0.12, 0.012, 0.05) * (1 - k / (yips + 1));
        }
      }
      if (env <= 0) continue;
      phase += hz / sr;
      phase -= Math.floor(phase);
      const p = 2 * Math.PI * phase;
      const tone =
        Math.sin(p) + 0.55 * Math.sin(2 * p) + 0.3 * Math.sin(3 * p) + 0.15 * Math.sin(4 * p);
      const bright = resonate(f1, tone);
      const breath = 0.08 * nextWhite(noise.rng);
      out[i] = (out[i] ?? 0) + gain * env * (0.6 * tone + 0.8 * bright + breath);
    }
  }
  return normalize(out);
}

/** A dog barking: 2–5 barks, each a falling, buzzy burst through two formants, with noise. */
export function renderDogBarks(rng: AudioRng, sr: number): Float32Array {
  const barks = 2 + Math.floor(nextUnit(rng) * 4);
  const starts: number[] = [];
  let at = 0;
  for (let b = 0; b < barks; b++) {
    starts.push(at);
    at += between(rng, 0.32, 0.7);
  }
  const out = new Float32Array(Math.ceil((at + 0.4) * sr));
  const f0 = between(rng, 380, 520);
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const formantA = resonator(between(rng, 650, 850), 0.985, sr);
  const formantB = resonator(between(rng, 1300, 1700), 0.98, sr);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let env = 0;
    let u = 0;
    for (const start of starts) {
      const length = 0.16;
      const e = note(t - start, length, 0.008, 0.11);
      if (e > env) {
        env = e;
        u = (t - start) / length;
      }
    }
    // A sawtooth falling from f0 to 0.65 f0 across the bark.
    phase += (f0 * (1 - 0.35 * u)) / sr;
    phase -= Math.floor(phase);
    const saw = 2 * phase - 1;
    const x = env * (saw + 0.5 * nextWhite(noise.rng));
    out[i] = resonate(formantA, x) + 0.7 * resonate(formantB, x) + 0.15 * x;
  }
  return normalize(out);
}

/** Wood creaking under load (stick-slip): clicks at a gliding, jittering rate through wood bodies. */
export function renderCreak(rng: AudioRng, sr: number): Float32Array {
  const lengthS = between(rng, 0.7, 1.6);
  const out = new Float32Array(Math.ceil((lengthS + 0.15) * sr));
  const low = resonator(between(rng, 180, 260), 0.996, sr);
  const mid = resonator(between(rng, 480, 650), 0.993, sr);
  const high = resonator(between(rng, 1100, 1500), 0.99, sr);
  const lowHz = between(rng, 25, 60);
  const peakHz = between(rng, 90, 180);
  let phase = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / lengthS;
    let x = 0;
    if (u <= 1) {
      // The slip rate swells and falls back; each slip is a click with a little jitter.
      const rate = lowHz + (peakHz - lowHz) * Math.sin(Math.PI * u) ** 2;
      phase += (rate * (0.85 + 0.3 * nextUnit(rng))) / sr;
      if (phase >= 1) {
        phase -= 1;
        x = (0.5 + 0.5 * nextUnit(rng)) * Math.sin(Math.PI * u);
      }
    }
    out[i] = resonate(low, x) + 0.7 * resonate(mid, x) + 0.35 * resonate(high, x);
  }
  return normalize(out);
}

/**
 * Thunder at `distanceM`: a crack when near, then rolling rumbles (brown noise in overlapping
 * swells); the air takes the highs away with distance (a lowpass from ~3 kHz near to ~250 Hz at
 * 8 km) and stretches the roll.
 */
export function renderThunder(rng: AudioRng, sr: number, distanceM: number): Float32Array {
  const far = Math.min(1, Math.max(0, (distanceM - 400) / 7600));
  const lengthS = 4 + 4 * far + between(rng, 0, 1.5);
  const out = new Float32Array(Math.ceil(lengthS * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const rolls = 4 + Math.floor(nextUnit(rng) * 5);
  const roll: { at: number; attack: number; decay: number; level: number }[] = [];
  for (let k = 0; k < rolls; k++) {
    roll.push({
      at: k === 0 ? 0 : between(rng, 0.1, 2.5 + 2 * far),
      attack: between(rng, 0.08, 0.35) * (1 + far),
      decay: between(rng, 0.7, 1.8) * (1 + far),
      level: k === 0 ? 1 : between(rng, 0.35, 0.9),
    });
  }
  const crack = far < 0.25 ? 1 - far * 4 : 0;
  const cutHz = 3000 * (250 / 3000) ** far;
  const a = 1 - Math.exp((-2 * Math.PI * cutHz) / sr);
  let lp1 = 0;
  let lp2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    let env = 0;
    for (const r of roll) {
      const u = t - r.at;
      if (u < 0) continue;
      env += r.level * (1 - Math.exp(-u / r.attack)) * Math.exp(-u / r.decay);
    }
    // The tail fades to nothing by the end.
    env *= Math.min(1, (lengthS - t) / 0.8);
    let x = env * nextBrown(noise) * 2;
    if (crack > 0 && t < 0.25) x += crack * Math.exp(-t / 0.05) * nextWhite(noise.rng) * 1.5;
    lp1 += a * (x - lp1);
    lp2 += a * (lp1 - lp2);
    out[i] = lp2;
  }
  return normalize(out);
}

/**
 * A foot in water (P9.5): a slap (a short low thump and a broadband splash burst) and droplets
 * falling back, each a little rising bubble ping.
 */
export function renderSplash(rng: AudioRng, sr: number): Float32Array {
  const lengthS = between(rng, 0.28, 0.4);
  const out = new Float32Array(Math.ceil(lengthS * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const splashLp = resonator(between(rng, 1800, 2600), 0.9, sr);
  const drops: { at: number; hz: number; level: number; lifeS: number }[] = [];
  const count = 7 + Math.floor(nextUnit(rng) * 9);
  for (let i = 0; i < count; i++) {
    drops.push({
      at: 0.02 + 0.22 * nextUnit(rng) ** 1.5,
      hz: between(rng, 900, 3200),
      level: between(rng, 0.15, 0.5),
      lifeS: between(rng, 0.008, 0.025),
    });
  }
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    // The slap: a 90 Hz thump over the first 40 ms, and a splash of filtered noise.
    let y = 0.6 * Math.exp(-t / 0.012) * Math.sin(2 * Math.PI * 90 * t);
    y += resonate(
      splashLp,
      nextWhite(noise.rng) * Math.exp(-t / 0.035) * (1 - Math.exp(-t / 0.002)),
    );
    for (const d of drops) {
      const u = t - d.at;
      if (u < 0 || u > d.lifeS * 6) continue;
      // A bubble's pitch rises as it shrinks: ×1.5 over its life.
      const hz = d.hz * (1 + 0.5 * Math.min(1, u / (d.lifeS * 3)));
      y += d.level * Math.exp(-u / d.lifeS) * Math.sin(2 * Math.PI * hz * u);
    }
    out[i] = y;
  }
  return normalize(out);
}

/**
 * A foot pulling out of mud (P9.5): a suction (noise through a resonance sweeping up from 250 to
 * 900 Hz as the seal breaks) and a couple of low pops.
 */
export function renderSquelch(rng: AudioRng, sr: number): Float32Array {
  const lengthS = between(rng, 0.22, 0.36);
  const out = new Float32Array(Math.ceil(lengthS * sr));
  const noise = createNoiseState(Math.floor(nextUnit(rng) * 1e9));
  const from = between(rng, 200, 320);
  const to = between(rng, 700, 1100);
  const pops = [between(rng, 0.03, 0.12), between(rng, 0.1, 0.2)];
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / sr;
    const u = t / lengthS;
    const hz = from * (to / from) ** u;
    const w = (2 * Math.PI * hz) / sr;
    const r = 0.96;
    // A resonator whose pitch moves: recomputed each sample (cheap at this length).
    const x = nextWhite(noise.rng) * Math.sin(Math.PI * Math.min(1, u * 1.3)) ** 2;
    const y = x * Math.sin(w) + 2 * r * Math.cos(w) * y1 - r * r * y2;
    y2 = y1;
    y1 = y;
    let pop = 0;
    for (const at of pops) {
      const v = t - at;
      if (v >= 0 && v < 0.04) pop += 0.5 * Math.exp(-v / 0.008) * Math.sin(2 * Math.PI * 160 * v);
    }
    out[i] = y + pop;
  }
  return normalize(out);
}

export type CallKind =
  | 'owl'
  | 'jackals'
  | 'dog'
  | 'creak'
  | 'thunder'
  | 'splash'
  | 'squelch'
  | 'lullaby'
  | 'stinger-rise'
  | 'stinger-hit'
  | 'phone-ring'
  | 'engine-idle'
  | 'engine-stall'
  | 'engine-cough'
  | 'mains-hum';

/** A render request (the synth worker's message). */
export type CallRequest = {
  readonly id: number;
  readonly kind: CallKind;
  readonly seed: number;
  readonly sampleRate: number;
  /** Thunder only: the strike's distance, m. */
  readonly distanceM?: number;
};

/** An impulse response request (P9.6, `impulse.ts`). */
export type ImpulseRequest = {
  readonly id: number;
  readonly kind: 'impulse';
  readonly spec: ImpulseSpec;
  readonly seed: number;
  readonly sampleRate: number;
};

/** What the synth worker is asked for, and what it answers: the samples per channel. */
export type SynthRequest = CallRequest | ImpulseRequest;
export type SynthReply = { readonly id: number; readonly channels: Float32Array[] };

/** Renders one call by kind (the worker's dispatcher). */
export function renderCall(r: Omit<CallRequest, 'id'> & { readonly id?: number }): Float32Array {
  const rng = createAudioRng(r.seed);
  switch (r.kind) {
    case 'owl':
      return renderOwl(rng, r.sampleRate);
    case 'jackals':
      return renderJackals(rng, r.sampleRate);
    case 'dog':
      return renderDogBarks(rng, r.sampleRate);
    case 'creak':
      return renderCreak(rng, r.sampleRate);
    case 'thunder':
      return renderThunder(rng, r.sampleRate, r.distanceM ?? 2000);
    case 'splash':
      return renderSplash(rng, r.sampleRate);
    case 'squelch':
      return renderSquelch(rng, r.sampleRate);
    case 'lullaby':
      return renderMusicBox(rng, r.sampleRate);
    case 'stinger-rise':
      return renderStingerRise(rng, r.sampleRate);
    case 'stinger-hit':
      return renderStingerHit(rng, r.sampleRate);
    case 'phone-ring':
      return renderPhoneRing(rng, r.sampleRate);
    case 'engine-idle':
      return renderEngineIdle(rng, r.sampleRate);
    case 'engine-stall':
      return renderEngineStall(rng, r.sampleRate);
    case 'engine-cough':
      return renderEngineCough(rng, r.sampleRate);
    case 'mains-hum':
      return renderMainsHum(rng, r.sampleRate);
  }
}
