/**
 * The heartbeat synth (P9.3, GDD §7.8 Dhadkan): a "lub" and a softer, higher "dub" per beat,
 * each a low sine whose pitch falls as it fades (a chest thump, not a drum), with a muffled valve
 * click on top. Triggered from outside (the game keeps the beat in step with the screen's pulse).
 * Pure and allocation-free per block.
 */
import type { AudioRng } from './noise';
import { createAudioRng, nextWhite } from './noise';

/** Beats sounding at once (a fast heart overlaps its tails). */
const HEART_VOICES = 4;

export const HEARTBEAT_DSP = {
  lub: { startHz: 92, endHz: 40, level: 1 },
  dub: { startHz: 110, endHz: 48, level: 0.62 },
  /** Pitch glide and level time constants, s. */
  glideS: 0.035,
  attackS: 0.004,
  decayS: 0.11,
  /** The click's level relative to the thump, and its lowpass (a one-pole), Hz. */
  click: 0.12,
  clickHz: 900,
} as const;

export type HeartbeatState = {
  readonly sampleRate: number;
  readonly rng: AudioRng;
  /** Per voice: time since the beat (s, < 0 = idle), level, start/end Hz, phase. */
  readonly t: Float32Array;
  readonly level: Float32Array;
  readonly startHz: Float32Array;
  readonly endHz: Float32Array;
  readonly phase: Float64Array;
  next: number;
  clickLp: number;
};

export function createHeartbeatState(seed: number, sampleRate: number): HeartbeatState {
  return {
    sampleRate,
    rng: createAudioRng(seed),
    t: new Float32Array(HEART_VOICES).fill(-1),
    level: new Float32Array(HEART_VOICES),
    startHz: new Float32Array(HEART_VOICES),
    endHz: new Float32Array(HEART_VOICES),
    phase: new Float64Array(HEART_VOICES),
    next: 0,
    clickLp: 0,
  };
}

/** Starts a beat: `kind` lub or dub, `strength` 0–1. */
export function triggerBeat(s: HeartbeatState, kind: 'lub' | 'dub', strength: number): void {
  const v = s.next;
  s.next = (s.next + 1) % HEART_VOICES;
  const k = HEARTBEAT_DSP[kind];
  s.t[v] = 0;
  s.level[v] = k.level * Math.min(1, Math.max(0, strength));
  s.startHz[v] = k.startHz;
  s.endHz[v] = k.endHz;
  s.phase[v] = 0;
}

/** Writes `frames` samples (overwriting `out`). */
export function processHeartbeat(s: HeartbeatState, out: Float32Array, frames: number): void {
  const dt = 1 / s.sampleRate;
  const { glideS, attackS, decayS, click, clickHz } = HEARTBEAT_DSP;
  const clickA = 1 - Math.exp((-2 * Math.PI * clickHz) / s.sampleRate);
  // Voices end once quieter than −80 dB.
  const endT = decayS * Math.log(1e4);
  for (let n = 0; n < frames; n++) {
    let y = 0;
    let clickIn = 0;
    for (let v = 0; v < HEART_VOICES; v++) {
      const t = s.t[v] ?? -1;
      if (t < 0) continue;
      const start = s.startHz[v] ?? 0;
      const end = s.endHz[v] ?? 0;
      const hz = end + (start - end) * Math.exp(-t / glideS);
      const phase = (s.phase[v] ?? 0) + hz * dt;
      s.phase[v] = phase - Math.floor(phase);
      const env = (s.level[v] ?? 0) * (1 - Math.exp(-t / attackS)) * Math.exp(-t / decayS);
      y += env * Math.sin(2 * Math.PI * phase);
      // The click: the first ~10 ms of noise under the thump.
      if (t < 0.01) clickIn += env * click * nextWhite(s.rng);
      const next = t + dt;
      s.t[v] = next > endT ? -1 : next;
    }
    s.clickLp += clickA * (clickIn - s.clickLp);
    out[n] = y + s.clickLp;
  }
}
