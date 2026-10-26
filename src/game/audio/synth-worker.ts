import type { CallKind, SynthReply, SynthRequest } from '@engine/audio/dsp/calls';
import type { ImpulseSpec } from '@engine/audio/dsp/impulse';

export type SynthWorker = {
  /** Renders a call off the main thread (mono). */
  render(
    kind: CallKind,
    seed: number,
    sampleRate: number,
    distanceM?: number,
  ): Promise<Float32Array>;
  /** Renders a stereo impulse response off the main thread. */
  renderImpulse(
    spec: ImpulseSpec,
    seed: number,
    sampleRate: number,
  ): Promise<readonly [Float32Array, Float32Array]>;
  /** Stops the worker; pending renders never settle. */
  dispose(): void;
};

/** The synth worker (`workers/audio-synth.worker.ts`, P9.4). */
export function createSynthWorker(): SynthWorker {
  // Vite bundles the worker from this literal URL (ES module worker, vite.config `worker`).
  const worker = new Worker(new URL('../../workers/audio-synth.worker.ts', import.meta.url), {
    type: 'module',
    name: 'audio-synth',
  });
  const pending = new Map<number, (channels: Float32Array[]) => void>();
  let nextId = 1;
  worker.onmessage = (event: MessageEvent<SynthReply>) => {
    const done = pending.get(event.data.id);
    pending.delete(event.data.id);
    done?.(event.data.channels);
  };
  const ask = (request: SynthRequest): Promise<Float32Array[]> =>
    new Promise((resolve) => {
      pending.set(request.id, resolve);
      worker.postMessage(request);
    });
  return {
    render: async (kind, seed, sampleRate, distanceM) => {
      const [samples] = await ask({ id: nextId++, kind, seed, sampleRate, distanceM });
      return samples ?? new Float32Array(0);
    },
    renderImpulse: async (spec, seed, sampleRate) => {
      const [left, right] = await ask({ id: nextId++, kind: 'impulse', spec, seed, sampleRate });
      const l = left ?? new Float32Array(1);
      return [l, right ?? l] as const;
    },
    dispose: () => {
      worker.terminate();
      pending.clear();
    },
  };
}
