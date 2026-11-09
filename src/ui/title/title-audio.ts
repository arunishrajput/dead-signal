/**
 * The title's one sound (P12.5): a short burst of tuning static as the needle crosses a station,
 * band-passed noise with a faint heterodyne whistle sliding under it, faded in and out over a few
 * milliseconds. Web Audio of its own (the game's audio engine lives in the game chunk), quiet, at
 * master × sfx from the settings. No rain: the owner wants recorded rain, not synthesized.
 */

export const TUNING_STATIC = {
  /** Peak gain at full volume: quiet, under where the game's sounds sit. */
  peak: 0.16,
  durationS: 0.15,
  attackS: 0.006,
  releaseS: 0.06,
  /** The noise's band centre is picked in this range per burst, so no two sound alike. */
  bandHz: [900, 2600],
  q: 0.8,
  /** A beat note sliding down as a carrier passes (relative to the peak). */
  whistleHz: [1800, 650],
  whistle: 0.18,
  /** Seconds of noise made once and read from a random offset per burst. */
  noiseS: 0.6,
} as const;

/** One burst's envelope (s after its start, gain): rise, hold, fall to silence. */
export function burstEnvelope(level: number): readonly (readonly [atS: number, gain: number])[] {
  const { peak, durationS, attackS, releaseS } = TUNING_STATIC;
  const top = Math.max(0, Math.min(1, level)) * peak;
  return [
    [0, 0],
    [attackS, top],
    [durationS - releaseS, top],
    [durationS, 0],
  ];
}

export type TuningStatic = {
  /** Plays one burst now (silent at zero volume, or before the browser lets audio start). */
  burst(): void;
  /** Closes the audio context and stops listening for gestures. */
  dispose(): void;
};

/**
 * The static player. Its context starts on the first burst and resumes on the next user gesture
 * if the browser held it back (the boot screen's Continue is usually that gesture already).
 * `level` reads the volume (0–1) when a burst plays.
 */
export function createTuningStatic(level: () => number): TuningStatic {
  let ctx: AudioContext | null = null;
  let noise: AudioBuffer | null = null;
  let disposed = false;

  const resume = (): void => {
    // Refused until a gesture: the next pointer or key press tries again.
    if (ctx?.state === 'suspended') ctx.resume().catch(() => undefined);
  };
  const open = (): AudioContext | null => {
    if (ctx || disposed || typeof AudioContext === 'undefined') return ctx;
    ctx = new AudioContext();
    const frames = Math.round(ctx.sampleRate * TUNING_STATIC.noiseS);
    noise = ctx.createBuffer(1, frames, ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < frames; i++) data[i] = Math.random() * 2 - 1;
    return ctx;
  };
  window.addEventListener('pointerdown', resume, true);
  window.addEventListener('keydown', resume, true);

  return {
    burst() {
      const volume = level();
      if (volume <= 0) return;
      const c = open();
      if (!c || !noise) return;
      // A suspended context would play the burst late, when it resumes: skip it instead.
      if (c.state !== 'running') {
        resume();
        return;
      }
      const t = c.currentTime;
      const { durationS, bandHz, q, whistleHz, whistle, noiseS } = TUNING_STATIC;
      const envelope = burstEnvelope(volume);

      const gain = c.createGain();
      gain.gain.setValueAtTime(0, t);
      for (const [at, g] of envelope) {
        if (at > 0) gain.gain.linearRampToValueAtTime(g, t + at);
      }
      gain.connect(c.destination);

      const src = c.createBufferSource();
      src.buffer = noise;
      const band = c.createBiquadFilter();
      band.type = 'bandpass';
      band.frequency.value = bandHz[0] + Math.random() * (bandHz[1] - bandHz[0]);
      band.Q.value = q;
      src.connect(band).connect(gain);
      src.start(t, Math.random() * (noiseS - durationS - 0.01), durationS + 0.01);

      const osc = c.createOscillator();
      osc.frequency.setValueAtTime(whistleHz[0], t);
      osc.frequency.exponentialRampToValueAtTime(whistleHz[1], t + durationS);
      const tone = c.createGain();
      tone.gain.value = whistle;
      osc.connect(tone).connect(gain);
      osc.start(t);
      osc.stop(t + durationS + 0.01);
      // Every node here is released by the browser once its sources stop.
    },
    dispose() {
      disposed = true;
      window.removeEventListener('pointerdown', resume, true);
      window.removeEventListener('keydown', resume, true);
      const c = ctx;
      ctx = null;
      noise = null;
      c?.close().catch(() => undefined);
    },
  };
}
