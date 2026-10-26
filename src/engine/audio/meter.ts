/** A debug level meter (P9.1): RMS and peak of a node's output, read on demand. */

export type Level = { readonly rmsDb: number; readonly peakDb: number };

export type Meter = {
  /** The last `fftSize` samples' RMS and peak, dBFS (−Infinity when silent). */
  read(): Level;
  dispose(): void;
};

const toDb = (x: number): number => (x > 0 ? 20 * Math.log10(x) : Number.NEGATIVE_INFINITY);

/** Taps `source` with an analyser (a fan-out: the signal path is untouched). */
export function createMeter(context: BaseAudioContext, source: AudioNode, fftSize = 2048): Meter {
  const analyser = context.createAnalyser();
  analyser.fftSize = fftSize;
  source.connect(analyser);
  const data = new Float32Array(analyser.fftSize);
  return {
    read: () => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      let peak = 0;
      for (let i = 0; i < data.length; i++) {
        const x = data[i] ?? 0;
        sum += x * x;
        peak = Math.max(peak, Math.abs(x));
      }
      return { rmsDb: toDb(Math.sqrt(sum / data.length)), peakDb: toDb(peak) };
    },
    dispose: () => {
      source.disconnect(analyser);
    },
  };
}
