import type { CallKind, CallRequest } from '@engine/audio/dsp/calls';

export type SynthWorker = {
  /** Renders a call off the main thread. */
  render(
    kind: CallKind,
    seed: number,
    sampleRate: number,
    distanceM?: number,
  ): Promise<Float32Array>;
  /** Stops the worker; pending renders never settle. */
  dispose(): void;
};

/** The one-shot synth worker (`workers/audio-synth.worker.ts`, P9.4). */
export function createSynthWorker(): SynthWorker {
  // Vite bundles the worker from this literal URL (ES module worker, vite.config `worker`).
  const worker = new Worker(new URL('../../workers/audio-synth.worker.ts', import.meta.url), {
    type: 'module',
    name: 'audio-synth',
  });
  const pending = new Map<number, (samples: Float32Array) => void>();
  let nextId = 1;
  worker.onmessage = (event: MessageEvent<{ id: number; samples: Float32Array }>) => {
    const done = pending.get(event.data.id);
    pending.delete(event.data.id);
    done?.(event.data.samples);
  };
  return {
    render: (kind, seed, sampleRate, distanceM) =>
      new Promise((resolve) => {
        const id = nextId++;
        pending.set(id, resolve);
        const request: CallRequest = { id, kind, seed, sampleRate, distanceM };
        worker.postMessage(request);
      }),
    dispose: () => {
      worker.terminate();
      pending.clear();
    },
  };
}
