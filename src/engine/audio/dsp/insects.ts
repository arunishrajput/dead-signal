/**
 * Night insects (P9.4, GDD §12): crickets and a katydid wash. Each cricket is a pure carrier in
 * the 3.8–5.6 kHz band switched by its song: chirpers sing groups of 3–5 pulses every half
 * second or so, trillers sing long trains of pulses then rest. Over them, a band of noise near
 * 6.5 kHz breathes slowly (the distant chorus). `density` 0–1 wakes more of them.
 * Pure and allocation-free per block.
 */
import type { AudioRng, NoiseState } from './noise';
import { createAudioRng, createNoiseState, nextUnit, nextWhite } from './noise';

export const INSECT_VOICES = 10;

export const INSECTS_DSP = {
  carrierLowHz: 3800,
  carrierHighHz: 5600,
  /** One pulse's length and the gap after it, s. */
  pulseS: 0.012,
  gapS: 0.01,
  /** Chirpers: pulses per chirp, and the chirp period, s. */
  chirpPulses: [3, 5],
  chirpPeriodS: [0.35, 0.9],
  /** Trillers: a trill's length and the rest after it, s. */
  trillS: [1.5, 5],
  restS: [0.8, 3],
  /** The share of voices that trill. */
  trillers: 0.3,
  level: 0.07,
  /** The chorus band: centre, Q (as a one-pole pair's resonance), level and breathing rate. */
  chorusHz: 6500,
  chorusLevel: 0.05,
  chorusBreathHz: 0.13,
} as const;

export type InsectsState = {
  readonly sampleRate: number;
  readonly rng: AudioRng;
  readonly noise: NoiseState;
  /** Per voice: carrier phase increment and phase, level, pans, song kind and timing. */
  readonly inc: Float32Array;
  readonly phase: Float32Array;
  readonly level: Float32Array;
  readonly panL: Float32Array;
  readonly panR: Float32Array;
  readonly triller: Uint8Array;
  /** Time into the current song cycle and the cycle's parameters, s. */
  readonly t: Float32Array;
  readonly onS: Float32Array;
  readonly cycleS: Float32Array;
  /** The voice's wake order (density admits the lowest first). */
  readonly rank: Float32Array;
  /** Bandpass memory for the chorus (a resonant two-pole). */
  b1: number;
  b2: number;
  breath: number;
};

const between = (rng: AudioRng, range: readonly [number, number]): number =>
  range[0] + (range[1] - range[0]) * nextUnit(rng);

/** Plans the next cycle of voice `v`'s song. */
function nextCycle(s: InsectsState, v: number): void {
  const D = INSECTS_DSP;
  const pulse = D.pulseS + D.gapS;
  if (s.triller[v]) {
    const on = between(s.rng, D.trillS);
    s.onS[v] = on;
    s.cycleS[v] = on + between(s.rng, D.restS);
  } else {
    const pulses = Math.round(between(s.rng, D.chirpPulses));
    s.onS[v] = pulses * pulse;
    s.cycleS[v] = between(s.rng, D.chirpPeriodS);
  }
}

export function createInsectsState(seed: number, sampleRate: number): InsectsState {
  const n = INSECT_VOICES;
  const s: InsectsState = {
    sampleRate,
    rng: createAudioRng(seed),
    noise: createNoiseState(seed ^ 0x1f3),
    inc: new Float32Array(n),
    phase: new Float32Array(n),
    level: new Float32Array(n),
    panL: new Float32Array(n),
    panR: new Float32Array(n),
    triller: new Uint8Array(n),
    t: new Float32Array(n),
    onS: new Float32Array(n),
    cycleS: new Float32Array(n),
    rank: new Float32Array(n),
    b1: 0,
    b2: 0,
    breath: 0,
  };
  const D = INSECTS_DSP;
  for (let v = 0; v < n; v++) {
    const hz = D.carrierLowHz + (D.carrierHighHz - D.carrierLowHz) * nextUnit(s.rng);
    s.inc[v] = hz / sampleRate;
    // Most are distant: a few loud ones nearby.
    s.level[v] = D.level * (0.2 + 0.8 * nextUnit(s.rng) ** 2);
    const pan = nextUnit(s.rng);
    s.panL[v] = Math.cos(pan * Math.PI * 0.5);
    s.panR[v] = Math.sin(pan * Math.PI * 0.5);
    s.triller[v] = nextUnit(s.rng) < D.trillers ? 1 : 0;
    s.rank[v] = (v + nextUnit(s.rng)) / n;
    nextCycle(s, v);
    // Start each somewhere in its cycle, so they don't all sing at once.
    s.t[v] = (s.cycleS[v] ?? 0) * nextUnit(s.rng);
  }
  return s;
}

/** Writes `frames` samples (overwriting). `density` 0 (silent) … 1 (every voice and the chorus). */
export function processInsects(
  s: InsectsState,
  outL: Float32Array,
  outR: Float32Array,
  frames: number,
  density: number,
): void {
  const D = INSECTS_DSP;
  const dt = 1 / s.sampleRate;
  const d = Math.min(1, Math.max(0, density));
  const pulse = D.pulseS + D.gapS;
  outL.fill(0, 0, frames);
  outR.fill(0, 0, frames);
  for (let v = 0; v < INSECT_VOICES; v++) {
    // A voice past the density keeps its timing (so it rejoins mid-song) but stays silent.
    const awake = (s.rank[v] ?? 1) < d;
    let t = s.t[v] ?? 0;
    let phase = s.phase[v] ?? 0;
    const inc = s.inc[v] ?? 0;
    const gl = (s.level[v] ?? 0) * (s.panL[v] ?? 0);
    const gr = (s.level[v] ?? 0) * (s.panR[v] ?? 0);
    for (let n = 0; n < frames; n++) {
      t += dt;
      if (t >= (s.cycleS[v] ?? 1)) {
        t -= s.cycleS[v] ?? 1;
        nextCycle(s, v);
      }
      if (!awake || t >= (s.onS[v] ?? 0)) continue;
      // Inside the song: pulses with a raised-cosine envelope, silent in the gaps.
      const inPulse = t % pulse;
      if (inPulse >= D.pulseS) continue;
      const env = 0.5 - 0.5 * Math.cos((2 * Math.PI * inPulse) / D.pulseS);
      phase += inc;
      if (phase >= 1) phase -= 1;
      const y = env * Math.sin(2 * Math.PI * phase);
      outL[n] = (outL[n] ?? 0) + y * gl;
      outR[n] = (outR[n] ?? 0) + y * gr;
    }
    s.t[v] = t;
    s.phase[v] = phase;
  }
  // The chorus: white noise through a resonant two-pole at `chorusHz`, breathing slowly.
  const w = (2 * Math.PI * D.chorusHz) / s.sampleRate;
  const r = 0.985;
  const c1 = 2 * r * Math.cos(w);
  const c2 = r * r;
  const chorus = D.chorusLevel * d * d * (1 - r);
  for (let n = 0; n < frames; n++) {
    s.breath += D.chorusBreathHz * dt;
    if (s.breath >= 1) s.breath -= 1;
    const y = nextWhite(s.noise.rng) + c1 * s.b1 - c2 * s.b2;
    s.b2 = s.b1;
    s.b1 = y;
    const amp = chorus * (0.6 + 0.4 * Math.sin(2 * Math.PI * s.breath));
    outL[n] = (outL[n] ?? 0) + y * amp;
    outR[n] = (outR[n] ?? 0) + y * amp * 0.9;
  }
}
