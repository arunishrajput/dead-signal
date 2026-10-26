/**
 * Running water (P9.4: the Syahi Gad, swollen in the monsoon): a low roar (brown noise) and a
 * rush (pink noise, lowpassed), both breathing slowly, with bubbles on top: each a sine whose
 * pitch rises as it decays (a Minnaert bubble's resonance as it rises and shrinks). `flow` 0–1:
 * a trickle to a torrent (louder, lower, more bubbles). Pure and allocation-free per block.
 */
import type { AudioRng, NoiseState } from './noise';
import { createAudioRng, createNoiseState, nextBrown, nextPink, nextUnit } from './noise';

const BUBBLE_VOICES = 16;

export const WATER_DSP = {
  roar: 0.12,
  rush: 0.1,
  /** The rush's lowpass: brighter for a trickle, Hz. */
  rushLowHz: 900,
  rushHighHz: 2400,
  /** Slow breathing of the level (±), and its rate, Hz. */
  breath: 0.3,
  breathHz: [0.07, 0.23],
  bubblesPerS: 70,
  bubbleHz: [260, 1100],
  /** Pitch rise over a bubble's life (×), and its decay, s. */
  bubbleRise: 1.6,
  bubbleS: [0.015, 0.05],
  bubbleLevel: 0.06,
} as const;

export type WaterState = {
  readonly sampleRate: number;
  readonly rng: AudioRng;
  readonly roarL: NoiseState;
  readonly roarR: NoiseState;
  readonly rushL: NoiseState;
  readonly rushR: NoiseState;
  lpL: number;
  lpR: number;
  breathA: number;
  breathB: number;
  /** Bubbles: phase, phase increment, its growth per sample, level, decay, pan. */
  readonly phase: Float32Array;
  readonly inc: Float32Array;
  readonly incGrowth: Float32Array;
  readonly level: Float32Array;
  readonly decay: Float32Array;
  readonly pan: Float32Array;
  untilBubble: number;
};

export function createWaterState(seed: number, sampleRate: number): WaterState {
  const n = BUBBLE_VOICES;
  return {
    sampleRate,
    rng: createAudioRng(seed),
    roarL: createNoiseState(seed ^ 0x11),
    roarR: createNoiseState(seed ^ 0x22),
    rushL: createNoiseState(seed ^ 0x33),
    rushR: createNoiseState(seed ^ 0x44),
    lpL: 0,
    lpR: 0,
    breathA: 0,
    breathB: 0.4,
    phase: new Float32Array(n),
    inc: new Float32Array(n),
    incGrowth: new Float32Array(n),
    level: new Float32Array(n),
    decay: new Float32Array(n),
    pan: new Float32Array(n),
    untilBubble: 0,
  };
}

function bubble(s: WaterState): void {
  const D = WATER_DSP;
  let slot = 0;
  for (let i = 1; i < BUBBLE_VOICES; i++) {
    if ((s.level[i] ?? 0) < (s.level[slot] ?? 0)) slot = i;
  }
  const hz = D.bubbleHz[0] * (D.bubbleHz[1] / D.bubbleHz[0]) ** nextUnit(s.rng);
  const life = D.bubbleS[0] + (D.bubbleS[1] - D.bubbleS[0]) * nextUnit(s.rng);
  const lifeSamples = life * s.sampleRate;
  s.phase[slot] = 0;
  s.inc[slot] = hz / s.sampleRate;
  // Rises ×bubbleRise over ~2 time constants.
  s.incGrowth[slot] = D.bubbleRise ** (1 / (2 * lifeSamples));
  s.level[slot] = D.bubbleLevel * (0.2 + 0.8 * nextUnit(s.rng));
  s.decay[slot] = Math.exp(-1 / lifeSamples);
  s.pan[slot] = nextUnit(s.rng);
}

/** Writes `frames` samples (overwriting). `flow` 0 (still) … 1 (a monsoon torrent). */
export function processWater(
  s: WaterState,
  outL: Float32Array,
  outR: Float32Array,
  frames: number,
  flow: number,
): void {
  const D = WATER_DSP;
  const f = Math.min(1, Math.max(0, flow));
  const sr = s.sampleRate;
  const dt = 1 / sr;
  const roar = D.roar * f;
  const rush = D.rush * (0.3 + 0.7 * f);
  const lpHz = D.rushHighHz + (D.rushLowHz - D.rushHighHz) * f;
  const lpA = 1 - Math.exp((-2 * Math.PI * lpHz) / sr);
  const rate = D.bubblesPerS * (0.2 + 0.8 * f);
  for (let n = 0; n < frames; n++) {
    s.breathA += D.breathHz[0] * dt;
    s.breathB += D.breathHz[1] * dt;
    if (s.breathA >= 1) s.breathA -= 1;
    if (s.breathB >= 1) s.breathB -= 1;
    const breath =
      1 + D.breath * 0.5 * (Math.sin(2 * Math.PI * s.breathA) + Math.sin(2 * Math.PI * s.breathB));
    s.lpL += lpA * (nextPink(s.rushL) - s.lpL);
    s.lpR += lpA * (nextPink(s.rushR) - s.lpR);
    let l = (nextBrown(s.roarL) * roar + s.lpL * rush) * breath;
    let r = (nextBrown(s.roarR) * roar + s.lpR * rush) * breath;
    if (rate > 0) {
      s.untilBubble -= rate / sr;
      while (s.untilBubble <= 0) {
        bubble(s);
        s.untilBubble += -Math.log(1 - nextUnit(s.rng));
      }
    }
    for (let v = 0; v < BUBBLE_VOICES; v++) {
      const level = s.level[v] ?? 0;
      if (level < 1e-5) continue;
      let phase = (s.phase[v] ?? 0) + (s.inc[v] ?? 0);
      if (phase >= 1) phase -= 1;
      s.phase[v] = phase;
      s.inc[v] = (s.inc[v] ?? 0) * (s.incGrowth[v] ?? 1);
      s.level[v] = level * (s.decay[v] ?? 0);
      const y = level * Math.sin(2 * Math.PI * phase);
      const pan = s.pan[v] ?? 0.5;
      l += y * (1 - pan);
      r += y * pan;
    }
    outL[n] = l;
    outR[n] = r;
  }
}
