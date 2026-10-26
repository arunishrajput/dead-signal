/**
 * Procedural rain (P9.3, GDD §12 "rain on leaves, tin and slate"): a stereo bed of filtered noise
 * plus individual drops. Drops arrive as a Poisson process whose rate climbs with the intensity;
 * each one is a damped resonator struck once (a sine that starts at zero and rings down), with a
 * random pitch, level and pan. `hardness` moves the drops from soft leaves (short, low ticks) to
 * tin (bright, ringing pings). Pure and allocation-free per block: the worklet calls `processRain`.
 */
import type { NoiseState } from './noise';
import { createAudioRng, createNoiseState, nextPink, nextUnit, nextWhite } from './noise';

/** Drops ringing at once (the loudest storm needs ~40; a new drop takes the quietest slot). */
export const RAIN_VOICES = 48;

export const RAIN_DSP = {
  /** Drops per second at full intensity (rate ∝ intensity²: a drizzle ~12 dB under a storm). */
  maxDropsPerS: 3200,
  /** Heavier rain falls in bigger drops: level × (1 − `dropGrowth` + `dropGrowth` × intensity). */
  dropGrowth: 0.5,
  /** The bed's level at full intensity, and its exponent (a drizzle is mostly drops). */
  bedGain: 0.22,
  bedCurve: 2.2,
  /** The bed's lowpass opens with intensity, Hz. */
  bedLowHz: 1800,
  bedHighHz: 7500,
  /** Removes rumble from the bed, Hz. */
  bedHighpassHz: 250,
  /** Peak drop level (most drops are far quieter: level = peak × u³). */
  dropPeak: 0.5,
  /**
   * Soft (leaves) → hard (tin): pitch range, Hz (a triangular spread in log pitch, so the band
   * has no hard edges), ring time constant, s, and the impact: a broadband splat at the strike,
   * its level relative to the ring and its decay, s (leaves are mostly splat, tin mostly ping).
   */
  soft: {
    lowHz: 900,
    highHz: 4800,
    ringLowS: 0.0015,
    ringHighS: 0.005,
    impact: 0.9,
    impactS: 0.0007,
  },
  hard: {
    lowHz: 1600,
    highHz: 7600,
    ringLowS: 0.012,
    ringHighS: 0.045,
    impact: 0.35,
    impactS: 0.0003,
  },
} as const;

export type RainState = {
  readonly sampleRate: number;
  readonly rng: ReturnType<typeof createAudioRng>;
  readonly noiseL: NoiseState;
  readonly noiseR: NoiseState;
  /** Resonator coefficients and memory per voice: y = c1·y1 − c2·y2. */
  readonly c1: Float32Array;
  readonly c2: Float32Array;
  readonly y1: Float32Array;
  readonly y2: Float32Array;
  /** Per voice: its level now (for picking the quietest slot) and pan gains. */
  readonly level: Float32Array;
  readonly decay: Float32Array;
  readonly panL: Float32Array;
  readonly panR: Float32Array;
  /** Per voice: the impact's level now and its decay per sample. */
  readonly impact: Float32Array;
  readonly impactDecay: Float32Array;
  /**
   * Expected drops until the next one (an Exp(1) draw, counted down by rate × dt): a Poisson
   * process with a time-varying rate, so a rain fading in from nothing starts dropping at once.
   */
  untilDrop: number;
  /** Bed filter memory: lowpass (2 one-poles) and highpass, per channel. */
  lpL1: number;
  lpL2: number;
  lpR1: number;
  lpR2: number;
  hpL: number;
  hpR: number;
  hpInL: number;
  hpInR: number;
};

export function createRainState(seed: number, sampleRate: number): RainState {
  return {
    sampleRate,
    rng: createAudioRng(seed),
    noiseL: createNoiseState(seed ^ 0x51ed),
    noiseR: createNoiseState(seed ^ 0xa3c9),
    c1: new Float32Array(RAIN_VOICES),
    c2: new Float32Array(RAIN_VOICES),
    y1: new Float32Array(RAIN_VOICES),
    y2: new Float32Array(RAIN_VOICES),
    level: new Float32Array(RAIN_VOICES),
    decay: new Float32Array(RAIN_VOICES),
    panL: new Float32Array(RAIN_VOICES),
    panR: new Float32Array(RAIN_VOICES),
    impact: new Float32Array(RAIN_VOICES),
    impactDecay: new Float32Array(RAIN_VOICES),
    untilDrop: 0,
    lpL1: 0,
    lpL2: 0,
    lpR1: 0,
    lpR2: 0,
    hpL: 0,
    hpR: 0,
    hpInL: 0,
    hpInR: 0,
  };
}

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** Starts a drop in the quietest voice. */
function strike(s: RainState, hardness: number, scale: number): void {
  let slot = 0;
  for (let i = 1; i < RAIN_VOICES; i++) {
    if ((s.level[i] ?? 0) < (s.level[slot] ?? 0)) slot = i;
  }
  const { soft, hard } = RAIN_DSP;
  const u = nextUnit(s.rng);
  // Pitches spread geometrically across the range; a few drops ring lower and louder.
  const lowHz = lerp(soft.lowHz, hard.lowHz, hardness);
  const highHz = lerp(soft.highHz, hard.highHz, hardness);
  const hz = lowHz * (highHz / lowHz) ** ((nextUnit(s.rng) + nextUnit(s.rng)) / 2);
  const ringS = lerp(
    lerp(soft.ringLowS, soft.ringHighS, u),
    lerp(hard.ringLowS, hard.ringHighS, u),
    hardness,
  );
  const w = (2 * Math.PI * hz) / s.sampleRate;
  const r = Math.exp(-1 / (ringS * s.sampleRate));
  const amp = RAIN_DSP.dropPeak * scale * nextUnit(s.rng) ** 3;
  const pan = nextUnit(s.rng);
  s.c1[slot] = 2 * r * Math.cos(w);
  s.c2[slot] = r * r;
  // y[−1] = 0, y[0] = a·sin(w): the ring starts at zero, so a drop never clicks.
  s.y2[slot] = 0;
  s.y1[slot] = amp * Math.sin(w);
  s.level[slot] = amp;
  s.decay[slot] = r;
  s.impact[slot] = amp * lerp(soft.impact, hard.impact, hardness);
  s.impactDecay[slot] = Math.exp(-1 / (lerp(soft.impactS, hard.impactS, hardness) * s.sampleRate));
  // Constant-power pan.
  s.panL[slot] = Math.cos(pan * Math.PI * 0.5);
  s.panR[slot] = Math.sin(pan * Math.PI * 0.5);
}

/**
 * Writes `frames` samples of rain into `outL`/`outR` (overwriting). `intensity` 0 (dry) … 1 (a
 * cloudburst), `hardness` 0 (leaves) … 1 (tin).
 */
export function processRain(
  s: RainState,
  outL: Float32Array,
  outR: Float32Array,
  frames: number,
  intensity: number,
  hardness: number,
): void {
  const sr = s.sampleRate;
  const i01 = Math.min(1, Math.max(0, intensity));
  const h01 = Math.min(1, Math.max(0, hardness));
  const rate = RAIN_DSP.maxDropsPerS * i01 * i01;
  const dropScale = 1 - RAIN_DSP.dropGrowth + RAIN_DSP.dropGrowth * i01;
  const bed = RAIN_DSP.bedGain * i01 ** RAIN_DSP.bedCurve;
  const lpHz = lerp(RAIN_DSP.bedLowHz, RAIN_DSP.bedHighHz, i01);
  const lpA = 1 - Math.exp((-2 * Math.PI * lpHz) / sr);
  const hpA = Math.exp((-2 * Math.PI * RAIN_DSP.bedHighpassHz) / sr);
  for (let n = 0; n < frames; n++) {
    if (rate > 0) {
      s.untilDrop -= rate / sr;
      while (s.untilDrop <= 0) {
        strike(s, h01, dropScale);
        s.untilDrop += -Math.log(1 - nextUnit(s.rng));
      }
    }
    let l = 0;
    let r = 0;
    if (bed > 0) {
      // Two cascaded one-pole lowpasses (12 dB/oct), then a one-pole highpass.
      s.lpL1 += lpA * (nextPink(s.noiseL) - s.lpL1);
      s.lpL2 += lpA * (s.lpL1 - s.lpL2);
      s.lpR1 += lpA * (nextPink(s.noiseR) - s.lpR1);
      s.lpR2 += lpA * (s.lpR1 - s.lpR2);
      s.hpL = hpA * (s.hpL + s.lpL2 - s.hpInL);
      s.hpInL = s.lpL2;
      s.hpR = hpA * (s.hpR + s.lpR2 - s.hpInR);
      s.hpInR = s.lpR2;
      l = s.hpL * bed;
      r = s.hpR * bed;
    }
    // The impacts share one noise sample per channel, each voice adding its envelope.
    let impactL = 0;
    let impactR = 0;
    for (let v = 0; v < RAIN_VOICES; v++) {
      const level = s.level[v] ?? 0;
      if (level < 1e-5) continue;
      const impact = s.impact[v] ?? 0;
      if (impact > 1e-5) {
        impactL += impact * (s.panL[v] ?? 0);
        impactR += impact * (s.panR[v] ?? 0);
        s.impact[v] = impact * (s.impactDecay[v] ?? 0);
      }
      const y = (s.c1[v] ?? 0) * (s.y1[v] ?? 0) - (s.c2[v] ?? 0) * (s.y2[v] ?? 0);
      s.y2[v] = s.y1[v] ?? 0;
      s.y1[v] = y;
      s.level[v] = level * (s.decay[v] ?? 0);
      l += y * (s.panL[v] ?? 0);
      r += y * (s.panR[v] ?? 0);
    }
    if (impactL > 0 || impactR > 0) {
      l += impactL * nextWhite(s.rng);
      r += impactR * nextWhite(s.rng);
    }
    outL[n] = l;
    outR[n] = r;
  }
}
