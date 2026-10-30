/**
 * Procedural rain (P9.3, GDD §12 "rain on leaves, tin and slate"): a stereo wash of filtered noise
 * plus individual drops. Drops arrive as a Poisson process whose rate climbs with the intensity;
 * each one is a tap of noise: white noise under a fast-decaying envelope through a broad bandpass
 * (a state-variable filter, Q ≤ 2.5), with a random centre, level and pan, plus a short splat at
 * the strike. No drop has a pitch: a struck resonator rings, and thousands of rings a second sound
 * like glass. `hardness` moves the taps from soft leaves and ground (dull, short, broad) to tin
 * (bright, snappy, a little longer) and brightens the wash. Pure and allocation-free per block:
 * the worklet calls `processRain`.
 */
import type { NoiseState } from './noise';
import { createAudioRng, createNoiseState, nextPink, nextUnit, nextWhite } from './noise';

/** Drops sounding at once (a storm fills them all; a new drop takes the quietest slot). */
export const RAIN_VOICES = 48;
/**
 * The taps read white noise from a table, each from its own random start (far cheaper than a
 * generator call per voice per sample); a tap is over long before the table's 170 ms repeat.
 */
const NOISE_TABLE = 8192;
const NOISE_MASK = NOISE_TABLE - 1;

export const RAIN_DSP = {
  /** Drops per second at full intensity (rate ∝ intensity²: a drizzle ~12 dB under a storm). */
  maxDropsPerS: 3200,
  /** Heavier rain falls in bigger drops: level × (1 − `dropGrowth` + `dropGrowth` × intensity). */
  dropGrowth: 0.5,
  /** The wash's level at full intensity, and its exponent (a drizzle is mostly drops). */
  bedGain: 2,
  bedCurve: 1.8,
  /** The wash's lowpass opens with intensity, Hz; tin brightens it by `bedHardHz`. */
  bedLowHz: 2000,
  bedHighHz: 6500,
  bedHardHz: 3000,
  /** Removes rumble from the wash, Hz. */
  bedHighpassHz: 280,
  /** Peak drop level (most drops are far quieter: level = peak × u³). */
  dropPeak: 2.75,
  /**
   * Soft (leaves, ground) → hard (tin): the tap's band centre, Hz (a triangular spread in log
   * frequency, so the band has no hard edges), its Q, and its envelope's time constant, s; the
   * splat at the strike, its level relative to the tap and its decay, s; and the drop's level
   * (tin is louder than leaves).
   */
  soft: {
    lowHz: 400,
    highHz: 3000,
    qLow: 0.7,
    qHigh: 1.3,
    tapLowS: 0.0012,
    tapHighS: 0.004,
    impact: 0.5,
    impactS: 0.0006,
    gain: 1,
  },
  hard: {
    lowHz: 1400,
    highHz: 7000,
    qLow: 1.2,
    qHigh: 2.4,
    tapLowS: 0.002,
    tapHighS: 0.008,
    impact: 0.35,
    impactS: 0.0003,
    gain: 1.4,
  },
  /** The splats pass a lowpass (raw white noise up to Nyquist only hisses), Hz. */
  impactHz: 6000,
  /** A tap stops once its envelope is this quiet (long under the wash). */
  silence: 3e-4,
} as const;

const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/**
 * A drop's tap for `hardness` and three draws in [0, 1): its band's centre, Hz, its Q and its
 * envelope's time constant, s.
 */
export function dropTap(
  hardness: number,
  pitch: number,
  breadth: number,
  length: number,
): { readonly hz: number; readonly q: number; readonly tapS: number } {
  const { soft, hard } = RAIN_DSP;
  const lowHz = lerp(soft.lowHz, hard.lowHz, hardness);
  const highHz = lerp(soft.highHz, hard.highHz, hardness);
  return {
    hz: lowHz * (highHz / lowHz) ** pitch,
    q: lerp(lerp(soft.qLow, soft.qHigh, breadth), lerp(hard.qLow, hard.qHigh, breadth), hardness),
    tapS: lerp(
      lerp(soft.tapLowS, soft.tapHighS, length),
      lerp(hard.tapLowS, hard.tapHighS, length),
      hardness,
    ),
  };
}

export type RainState = {
  readonly sampleRate: number;
  readonly rng: ReturnType<typeof createAudioRng>;
  readonly noiseL: NoiseState;
  readonly noiseR: NoiseState;
  readonly table: Float32Array;
  /** Samples rendered (wrapping): where every tap is in the table, past its own start. */
  clock: number;
  /** Per voice: where its noise starts in the table. */
  readonly start: Int32Array;
  /** Per voice: the bandpass's coefficients and memory (a trapezoidal state-variable filter). */
  readonly a1: Float32Array;
  readonly a2: Float32Array;
  readonly a3: Float32Array;
  readonly k: Float32Array;
  readonly ic1: Float32Array;
  readonly ic2: Float32Array;
  /** Per voice: the envelope now (also picks the quietest slot), its decay, and pan gains. */
  readonly level: Float32Array;
  readonly decay: Float32Array;
  readonly panL: Float32Array;
  readonly panR: Float32Array;
  /** Per voice: the splat's level now and its decay per sample. */
  readonly impact: Float32Array;
  readonly impactDecay: Float32Array;
  /**
   * Expected drops until the next one (an Exp(1) draw, counted down by rate × dt): a Poisson
   * process with a time-varying rate, so a rain fading in from nothing starts dropping at once.
   */
  untilDrop: number;
  /** The splats' lowpass memory, per channel. */
  impL: number;
  impR: number;
  /** Wash filter memory: lowpass (2 one-poles) and highpass, per channel. */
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
    table: whiteTable(seed ^ 0x7f4a),
    clock: 0,
    start: new Int32Array(RAIN_VOICES),
    a1: new Float32Array(RAIN_VOICES),
    a2: new Float32Array(RAIN_VOICES),
    a3: new Float32Array(RAIN_VOICES),
    k: new Float32Array(RAIN_VOICES),
    ic1: new Float32Array(RAIN_VOICES),
    ic2: new Float32Array(RAIN_VOICES),
    level: new Float32Array(RAIN_VOICES),
    decay: new Float32Array(RAIN_VOICES),
    panL: new Float32Array(RAIN_VOICES),
    panR: new Float32Array(RAIN_VOICES),
    impact: new Float32Array(RAIN_VOICES),
    impactDecay: new Float32Array(RAIN_VOICES),
    untilDrop: 0,
    impL: 0,
    impR: 0,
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

function whiteTable(seed: number): Float32Array {
  const rng = createAudioRng(seed);
  const table = new Float32Array(NOISE_TABLE);
  for (let i = 0; i < NOISE_TABLE; i++) table[i] = nextWhite(rng);
  return table;
}

/** Starts a drop in the quietest voice. */
function strike(s: RainState, hardness: number, scale: number): void {
  let slot = 0;
  for (let i = 1; i < RAIN_VOICES; i++) {
    if ((s.level[i] ?? 0) < (s.level[slot] ?? 0)) slot = i;
  }
  const u = nextUnit(s.rng);
  const tap = dropTap(hardness, (nextUnit(s.rng) + nextUnit(s.rng)) / 2, nextUnit(s.rng), u);
  // The bandpass (Simper's trapezoidal SVF): its band output times k peaks at unity.
  const g = Math.tan((Math.PI * Math.min(tap.hz, 0.45 * s.sampleRate)) / s.sampleRate);
  const k = 1 / tap.q;
  const a1 = 1 / (1 + g * (g + k));
  s.a1[slot] = a1;
  s.a2[slot] = g * a1;
  s.a3[slot] = g * g * a1;
  s.k[slot] = k;
  s.ic1[slot] = 0;
  s.ic2[slot] = 0;
  s.start[slot] = Math.floor(nextUnit(s.rng) * NOISE_TABLE);
  const { soft, hard } = RAIN_DSP;
  const amp =
    RAIN_DSP.dropPeak * lerp(soft.gain, hard.gain, hardness) * scale * nextUnit(s.rng) ** 3;
  s.level[slot] = amp;
  s.decay[slot] = Math.exp(-1 / (tap.tapS * s.sampleRate));
  // The splat is scaled to the tap's band (a broad band carries more of the noise's power).
  s.impact[slot] = amp * lerp(soft.impact, hard.impact, hardness) * 0.25;
  s.impactDecay[slot] = Math.exp(-1 / (lerp(soft.impactS, hard.impactS, hardness) * s.sampleRate));
  // Constant-power pan.
  const pan = nextUnit(s.rng);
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
  const lpHz = lerp(RAIN_DSP.bedLowHz, RAIN_DSP.bedHighHz, i01) + RAIN_DSP.bedHardHz * h01;
  const lpA = 1 - Math.exp((-2 * Math.PI * lpHz) / sr);
  const hpA = Math.exp((-2 * Math.PI * RAIN_DSP.bedHighpassHz) / sr);
  const impA = 1 - Math.exp((-2 * Math.PI * RAIN_DSP.impactHz) / sr);
  const silence = RAIN_DSP.silence;
  const table = s.table;
  for (let n = 0; n < frames; n++) {
    s.clock = (s.clock + 1) & NOISE_MASK;
    const clock = s.clock;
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
    // The splats share one noise sample per channel, each voice adding its envelope.
    let impactL = 0;
    let impactR = 0;
    for (let v = 0; v < RAIN_VOICES; v++) {
      const level = s.level[v] ?? 0;
      if (level < silence) continue;
      const impact = s.impact[v] ?? 0;
      if (impact > silence) {
        impactL += impact * (s.panL[v] ?? 0);
        impactR += impact * (s.panR[v] ?? 0);
        s.impact[v] = impact * (s.impactDecay[v] ?? 0);
      }
      // The tap: enveloped white noise through the voice's bandpass.
      const ic1 = s.ic1[v] ?? 0;
      const ic2 = s.ic2[v] ?? 0;
      const v3 = level * (table[(clock + (s.start[v] ?? 0)) & NOISE_MASK] ?? 0) - ic2;
      const v1 = (s.a1[v] ?? 0) * ic1 + (s.a2[v] ?? 0) * v3;
      const v2 = ic2 + (s.a2[v] ?? 0) * ic1 + (s.a3[v] ?? 0) * v3;
      s.ic1[v] = 2 * v1 - ic1;
      s.ic2[v] = 2 * v2 - ic2;
      s.level[v] = level * (s.decay[v] ?? 0);
      const y = (s.k[v] ?? 0) * v1;
      l += y * (s.panL[v] ?? 0);
      r += y * (s.panR[v] ?? 0);
    }
    s.impL += impA * (impactL * nextWhite(s.rng) - s.impL);
    s.impR += impA * (impactR * nextWhite(s.rng) - s.impR);
    outL[n] = l + s.impL;
    outR[n] = r + s.impR;
  }
}
