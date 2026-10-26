/**
 * The AM radio chain (P9.7, ARCHITECTURE §16, GDD §12: band-limited 300 Hz–3.4 kHz, fading,
 * heterodyne whistles, static that answers interference):
 *
 * ```
 * program ─ waveshaper ─ highpass ─ lowpass ×2 ─ signal gain ─ fading gain ─┐
 * noise ─ static band (highpass, lowpass ×2) ─ static gain ──────────────────┼─ output
 * whistle (sine, the beat against a neighbouring carrier) ─ whistle gain ────┘
 * ```
 * The band comes after the waveshaper (the detector's distortion, then the small speaker), so the
 * clipping's harmonics don't put back the highs; two lowpasses make it 24 dB/octave.
 * The signal (0–1: how well the station comes in) sets the program's level and how deep the slow
 * fading goes; the static rises as the signal falls; detuning (kHz off the station) drops the
 * program and sweeps a whistle whose pitch is the offset's beat. Interference (0–1) adds static
 * on top (a creature near, the screen's static). Off, the chain is silent.
 */

export type RadioTuning = {
  /** The AM voice band, Hz. */
  readonly lowHz: number;
  readonly highHz: number;
  /** Waveshaper drive: tanh(drive·x) / tanh(drive), the cheap set's soft clipping. */
  readonly drive: number;
  /** Static at no signal (linear), its curve over (1 − signal), and crackle pops a second. */
  readonly staticGain: number;
  readonly staticCurve: number;
  readonly crackle: number;
  /** Slow AM fading at a weak signal: rate, Hz, and depth at no signal (0–1). */
  readonly fadingHz: number;
  readonly fadingDepth: number;
  /** Detune: clean within `lockKhz`, the program gone by `lostKhz`. */
  readonly lockKhz: number;
  readonly lostKhz: number;
  /** The whistle: Hz per kHz of detune (capped), and its level at its peak (~1.5 kHz off). */
  readonly whistleHzPerKhz: number;
  readonly whistleMaxHz: number;
  readonly whistleGain: number;
  /** Changes ease with this time constant, s. */
  readonly smoothingS: number;
};

export type RadioChain = {
  /** Program in (voice, music). */
  readonly input: AudioNode;
  /** To a bus, or a spatial emitter's input. */
  readonly output: AudioNode;
  readonly on: boolean;
  readonly signal: number;
  readonly detuneKhz: number;
  readonly interference: number;
  /** Switches the set on (static, program) or off (silent), faded. */
  setOn(on: boolean): void;
  /** 0 nothing … 1 a strong, clear station. */
  setSignal(strength: number): void;
  /** kHz off the station (sign ignored). */
  setDetune(offsetKhz: number): void;
  /** Extra static, 0–1. */
  setInterference(amount: number): void;
  dispose(): void;
};

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The program's level at a detune: 1 within the lock, falling to 0 by `lostKhz`. */
export function detuneLevel(offsetKhz: number, t: RadioTuning): number {
  const d = Math.abs(offsetKhz);
  if (d <= t.lockKhz) return 1;
  const u = clamp01((d - t.lockKhz) / (t.lostKhz - t.lockKhz));
  return 1 - u * u * (3 - 2 * u);
}

/** The whistle's pitch and level at a detune: silent when locked, loudest a little off. */
export function whistle(
  offsetKhz: number,
  t: RadioTuning,
): { readonly hz: number; readonly gain: number } {
  const d = Math.abs(offsetKhz);
  if (d <= t.lockKhz) return { hz: 0, gain: 0 };
  const hz = Math.min(t.whistleMaxHz, d * t.whistleHzPerKhz);
  // Rises off the lock, peaks about a kHz and a half off, fades as the station is lost.
  const rise = clamp01((d - t.lockKhz) / 1);
  const fall = 1 - clamp01((d - 1.5) / (t.lostKhz - 1.5));
  return { hz, gain: t.whistleGain * rise * fall };
}

/** The static's level for a signal and extra interference (both 0–1). */
export function staticLevel(signal: number, interference: number, t: RadioTuning): number {
  return t.staticGain * Math.max((1 - clamp01(signal)) ** t.staticCurve, clamp01(interference));
}

/** The curve of the waveshaper: tanh soft clipping, unity at full scale. */
export function shaperCurve(drive: number, size = 1025): Float32Array<ArrayBuffer> {
  const curve = new Float32Array(size);
  const norm = Math.tanh(drive);
  for (let i = 0; i < size; i++) {
    const x = (i / (size - 1)) * 2 - 1;
    curve[i] = Math.tanh(drive * x) / norm;
  }
  return curve;
}

/**
 * Builds the chain. `noise` is the static's source (white noise; with `crackle`, its pops-per-
 * second param when the source has one); the chain owns neither.
 */
export function createRadioChain(
  context: BaseAudioContext,
  noise: AudioNode,
  crackle: AudioParam | null,
  t: RadioTuning,
): RadioChain {
  const input = context.createGain();
  const highpass = context.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = t.lowHz;
  highpass.Q.value = Math.SQRT1_2;
  const lowpass = context.createBiquadFilter();
  lowpass.type = 'lowpass';
  lowpass.frequency.value = t.highHz;
  lowpass.Q.value = Math.SQRT1_2;
  const lowpass2 = context.createBiquadFilter();
  lowpass2.type = 'lowpass';
  lowpass2.frequency.value = t.highHz;
  lowpass2.Q.value = Math.SQRT1_2;
  const shaper = context.createWaveShaper();
  shaper.curve = shaperCurve(t.drive);
  shaper.oversample = '2x';
  const program = context.createGain();
  program.gain.value = 0;
  const fading = context.createGain();
  fading.gain.value = 1;
  const lfo = context.createOscillator();
  lfo.frequency.value = t.fadingHz;
  const lfoDepth = context.createGain();
  lfoDepth.gain.value = 0;
  lfo.connect(lfoDepth).connect(fading.gain);
  lfo.start();

  const staticHigh = context.createBiquadFilter();
  staticHigh.type = 'highpass';
  staticHigh.frequency.value = t.lowHz;
  const staticLow = context.createBiquadFilter();
  staticLow.type = 'lowpass';
  staticLow.frequency.value = t.highHz;
  const staticLow2 = context.createBiquadFilter();
  staticLow2.type = 'lowpass';
  staticLow2.frequency.value = t.highHz;
  const staticGain = context.createGain();
  staticGain.gain.value = 0;

  const tone = context.createOscillator();
  tone.frequency.value = 1000;
  const toneGain = context.createGain();
  toneGain.gain.value = 0;
  tone.connect(toneGain);
  tone.start();

  const output = context.createGain();
  output.gain.value = 0;
  input.connect(shaper).connect(highpass).connect(lowpass).connect(lowpass2).connect(program);
  program.connect(fading).connect(output);
  noise.connect(staticHigh).connect(staticLow).connect(staticLow2).connect(staticGain);
  staticGain.connect(output);
  toneGain.connect(output);

  let on = false;
  let signal = 1;
  let detuneKhz = 0;
  let interference = 0;
  const apply = (): void => {
    const now = context.currentTime;
    const tau = t.smoothingS;
    const level = clamp01(signal) * detuneLevel(detuneKhz, t);
    program.gain.setTargetAtTime(level, now, tau);
    // Fading: the gain swings ±depth/2 round 1 − depth/2 (never above 1), deeper as it weakens.
    const depth = t.fadingDepth * (1 - clamp01(signal));
    fading.gain.setTargetAtTime(1 - depth / 2, now, tau);
    lfoDepth.gain.setTargetAtTime(depth / 2, now, tau);
    const s = staticLevel(level, interference, t);
    staticGain.gain.setTargetAtTime(s, now, tau);
    crackle?.setTargetAtTime(t.crackle * (s / t.staticGain), now, tau);
    const w = whistle(detuneKhz, t);
    if (w.hz > 0) tone.frequency.setTargetAtTime(w.hz, now, tau);
    toneGain.gain.setTargetAtTime(w.gain * clamp01(signal + 0.3), now, tau);
    output.gain.setTargetAtTime(on ? 1 : 0, now, tau);
  };
  apply();

  return {
    input,
    output,
    get on() {
      return on;
    },
    get signal() {
      return signal;
    },
    get detuneKhz() {
      return detuneKhz;
    },
    get interference() {
      return interference;
    },
    setOn: (value) => {
      on = value;
      apply();
    },
    setSignal: (value) => {
      signal = clamp01(value);
      apply();
    },
    setDetune: (value) => {
      detuneKhz = value;
      apply();
    },
    setInterference: (value) => {
      interference = clamp01(value);
      apply();
    },
    dispose: () => {
      noise.disconnect(staticHigh);
      lfo.stop();
      tone.stop();
      for (const node of [input, shaper, highpass, lowpass, lowpass2, program, fading]) {
        node.disconnect();
      }
      for (const node of [lfo, lfoDepth, staticHigh, staticLow, staticLow2, staticGain]) {
        node.disconnect();
      }
      for (const node of [tone, toneGain, output]) node.disconnect();
    },
  };
}
