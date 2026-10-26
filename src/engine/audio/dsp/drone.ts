/**
 * A tanpura-like drone (P9.3, GDD §12: "a tanpura bed that bends out of tune as fear rises"):
 * four strings tuned Pa (low), Sa, Sa, Sa (low), plucked in turn and left to ring. Each string is
 * additive (harmonics from a sine table), and its *jawari* (the bridge's buzz) is a bright band
 * sweeping up the harmonics after each pluck. `detune` 0 keeps it in tune; toward 1 each string
 * drifts on its own (up to ± `maxDetuneCents`) and wobbles, so the bed sours.
 * Amplitudes are computed per block and ramped across it; the inner loop is table lookups.
 */
import type { AudioRng } from './noise';
import { createAudioRng, nextUnit } from './noise';

export const DRONE_DSP = {
  /** Each string's pitch as a ratio of Sa: Pa below, Sa, Sa, Sa an octave below. */
  strings: [0.75, 1, 1, 0.5],
  /** Pan per string (−1 left … 1 right). */
  pans: [-0.35, 0.2, -0.1, 0.3],
  /** A string is plucked every this long, in turn, s (a cycle of four ≈ 4.6 s). */
  pluckEveryS: 1.15,
  /** A string's ring time constant, s; higher harmonics fade faster. */
  ringS: 4.2,
  harmonicDamping: 0.18,
  harmonics: 18,
  /** The jawari's bright band: it climbs from `fromH` to `toH` over `sweepS` after a pluck. */
  jawari: { fromH: 2, toH: 11, sweepS: 2.4, widthH: 1.8, boost: 2.2 },
  attackS: 0.012,
  maxDetuneCents: 38,
  /** Drift re-aims about this often, s; a wobble at `wobbleHz` grows with detune². */
  driftS: 2.6,
  wobbleHz: 4.7,
  wobbleCents: 10,
  level: 0.16,
} as const;

const TABLE_SIZE = 4096;
const SINE = new Float32Array(TABLE_SIZE + 1);
for (let i = 0; i <= TABLE_SIZE; i++) SINE[i] = Math.sin((2 * Math.PI * i) / TABLE_SIZE);

function sineAt(phase: number): number {
  const x = phase * TABLE_SIZE;
  const i = Math.floor(x);
  const f = x - i;
  const a = SINE[i] ?? 0;
  return a + ((SINE[i + 1] ?? 0) - a) * f;
}

export type DroneState = {
  readonly sampleRate: number;
  readonly rng: AudioRng;
  /** Per string × harmonic: phase 0–1, and the amplitude at the end of the last block. */
  readonly phase: Float64Array;
  readonly amp: Float32Array;
  /** Per string: time since its pluck (s), its level when plucked again, drift now and aim. */
  readonly t: Float32Array;
  readonly residual: Float32Array;
  readonly drift: Float32Array;
  readonly driftAim: Float32Array;
  readonly wobblePhase: Float64Array;
  untilPluckS: number;
  nextString: number;
  untilDriftS: number;
};

export function createDroneState(seed: number, sampleRate: number): DroneState {
  const strings = DRONE_DSP.strings.length;
  const t = new Float32Array(strings).fill(1e3); // silent until plucked
  return {
    sampleRate,
    rng: createAudioRng(seed),
    phase: new Float64Array(strings * DRONE_DSP.harmonics),
    amp: new Float32Array(strings * DRONE_DSP.harmonics),
    t,
    residual: new Float32Array(strings),
    drift: new Float32Array(strings),
    driftAim: new Float32Array(strings),
    wobblePhase: new Float64Array(strings),
    untilPluckS: 0,
    nextString: 0,
    untilDriftS: 0,
  };
}

/** A string's envelope `t` s after its pluck (with what was still ringing when plucked). */
function envelope(t: number, residual: number): number {
  const decay = Math.exp(-t / DRONE_DSP.ringS);
  return Math.max(residual * decay, (1 - Math.exp(-t / DRONE_DSP.attackS)) * decay);
}

/** One harmonic's level (1-based `h`) at `t` s after the pluck; `brightness` 0–1. */
export function harmonicLevel(h: number, t: number, brightness: number): number {
  const { jawari, harmonicDamping, ringS } = DRONE_DSP;
  const k = jawari.fromH + (jawari.toH - jawari.fromH) * Math.min(1, t / jawari.sweepS);
  const d = (h - k) / jawari.widthH;
  const buzz = 1 + jawari.boost * brightness * Math.exp(-d * d);
  // Higher harmonics start weaker (1/h, less so when bright) and die sooner.
  const tilt = h ** -(1.25 - 0.5 * brightness);
  return tilt * buzz * Math.exp((-t * harmonicDamping * (h - 1)) / ringS);
}

/**
 * Writes `frames` samples of the drone into `outL`/`outR` (overwriting). `saHz` is Sa's pitch,
 * `detune` 0–1 sours it, `brightness` 0–1 opens the jawari.
 */
export function processDrone(
  s: DroneState,
  outL: Float32Array,
  outR: Float32Array,
  frames: number,
  saHz: number,
  detune: number,
  brightness: number,
): void {
  const D = DRONE_DSP;
  const blockS = frames / s.sampleRate;
  const nyquist = s.sampleRate * 0.45;
  outL.fill(0, 0, frames);
  outR.fill(0, 0, frames);

  s.untilPluckS -= blockS;
  if (s.untilPluckS <= 0) {
    const i = s.nextString;
    s.residual[i] = envelope(s.t[i] ?? 0, s.residual[i] ?? 0);
    s.t[i] = 0;
    s.nextString = (i + 1) % D.strings.length;
    s.untilPluckS += D.pluckEveryS;
  }
  s.untilDriftS -= blockS;
  if (s.untilDriftS <= 0) {
    for (let i = 0; i < D.strings.length; i++) s.driftAim[i] = nextUnit(s.rng) * 2 - 1;
    s.untilDriftS += D.driftS * (0.6 + 0.8 * nextUnit(s.rng));
  }

  const driftA = 1 - Math.exp(-blockS / D.driftS);
  for (let si = 0; si < D.strings.length; si++) {
    const drift = (s.drift[si] ?? 0) + driftA * ((s.driftAim[si] ?? 0) - (s.drift[si] ?? 0));
    s.drift[si] = drift;
    const wobble = (s.wobblePhase[si] ?? 0) + D.wobbleHz * blockS * (0.9 + 0.05 * si);
    s.wobblePhase[si] = wobble - Math.floor(wobble);
    const cents =
      detune * D.maxDetuneCents * drift + detune * detune * D.wobbleCents * sineAt(wobble % 1);
    const hz = saHz * (D.strings[si] ?? 1) * 2 ** (cents / 1200);
    const t1 = (s.t[si] ?? 0) + blockS;
    s.t[si] = t1;
    const env = envelope(t1, s.residual[si] ?? 0) * D.level;
    const pan = D.pans[si] ?? 0;
    const gl = Math.cos((pan + 1) * Math.PI * 0.25);
    const gr = Math.sin((pan + 1) * Math.PI * 0.25);
    for (let h = 1; h <= D.harmonics; h++) {
      const k = si * D.harmonics + (h - 1);
      const from = s.amp[k] ?? 0;
      const to = h * hz < nyquist ? env * harmonicLevel(h, t1, brightness) : 0;
      s.amp[k] = to;
      if (from < 1e-6 && to < 1e-6) continue;
      const inc = (h * hz) / s.sampleRate;
      let phase = s.phase[k] ?? 0;
      const step = (to - from) / frames;
      let a = from;
      for (let n = 0; n < frames; n++) {
        const y = a * sineAt(phase);
        outL[n] = (outL[n] ?? 0) + y * gl;
        outR[n] = (outR[n] ?? 0) + y * gr;
        phase += inc;
        if (phase >= 1) phase -= 1;
        a += step;
      }
      s.phase[k] = phase;
    }
  }
}
