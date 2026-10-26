/**
 * Procedural sources on the main thread (P9.3): loads the worklet module once per context and
 * creates its nodes. Each source is an `AudioWorkletNode` with named params; connect it like any
 * node and `dispose()` it to end the processor (it stops processing and can be collected).
 */
import type { NoiseColor } from './dsp/noise';
import type { ProcessorMessage } from './worklets/names';
import { PROCESSORS } from './worklets/names';
import workletUrl from './worklets/procedural.worklet.ts?worker&url';

const modules = new WeakMap<BaseAudioContext, Promise<void>>();

/**
 * Loads the procedural processors into `context` (once; later calls share the promise). Rejects
 * where AudioWorklet is missing (an insecure context, an old browser): procedural layers are then
 * skipped by the caller.
 */
export function loadProcedural(context: BaseAudioContext): Promise<void> {
  let loading = modules.get(context);
  if (!loading) {
    loading = context.audioWorklet
      ? context.audioWorklet.addModule(workletUrl)
      : Promise.reject(new Error('AudioWorklet unavailable'));
    modules.set(context, loading);
  }
  return loading;
}

export type ProceduralSource = {
  readonly node: AudioWorkletNode;
  /** A parameter by name (throws for a name the processor doesn't have). */
  param(name: string): AudioParam;
  /** Disconnects and ends the processor. */
  dispose(): void;
};

function source(
  context: BaseAudioContext,
  name: string,
  channels: number,
  processorOptions: Record<string, unknown>,
): ProceduralSource {
  const node = new AudioWorkletNode(context, name, {
    numberOfInputs: 0,
    numberOfOutputs: 1,
    outputChannelCount: [channels],
    processorOptions,
  });
  const dispose: ProcessorMessage = { type: 'dispose' };
  return {
    node,
    param: (p) => {
      const param = node.parameters.get(p);
      if (!param) throw new Error(`${name} has no parameter ${p}`);
      return param;
    },
    dispose: () => {
      node.disconnect();
      node.port.postMessage(dispose);
    },
  };
}

/** Stereo (decorrelated) or mono noise; `crackle` param: pops per second. */
export function createNoiseSource(
  context: BaseAudioContext,
  options: { readonly color: NoiseColor; readonly seed: number; readonly channels?: 1 | 2 },
): ProceduralSource {
  return source(context, PROCESSORS.noise, options.channels ?? 2, {
    color: options.color,
    seed: options.seed,
  });
}

/** Stereo rain; params `intensity` 0–1, `hardness` 0 (leaves) … 1 (tin). */
export function createRainSource(context: BaseAudioContext, seed: number): ProceduralSource {
  return source(context, PROCESSORS.rain, 2, { seed });
}

/** The stereo tanpura drone; params `saHz`, `detune` 0–1, `brightness` 0–1. */
export function createDroneSource(context: BaseAudioContext, seed: number): ProceduralSource {
  return source(context, PROCESSORS.drone, 2, { seed });
}

/** The procedural beds (P9.4), stereo, each with one `amount` param (0–1). */
export type BedKind = 'insects' | 'frogs' | 'water';

/** Insects (`amount`: density), frogs (density) or running water (flow). */
export function createBedSource(
  context: BaseAudioContext,
  kind: BedKind,
  seed: number,
): ProceduralSource {
  return source(context, PROCESSORS[kind], 2, { seed });
}

export type HeartbeatSource = ProceduralSource & {
  /** Thumps now: a lub or the softer dub, `strength` 0–1. */
  beat(kind: 'lub' | 'dub', strength: number): void;
};

/** The mono heartbeat synth, triggered per beat. */
export function createHeartbeatSource(context: BaseAudioContext, seed: number): HeartbeatSource {
  const base = source(context, PROCESSORS.heartbeat, 1, { seed });
  return {
    ...base,
    beat: (kind, strength) => {
      const message: ProcessorMessage = { type: 'beat', kind, strength };
      base.node.port.postMessage(message);
    },
  };
}
