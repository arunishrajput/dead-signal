/**
 * The procedural processors (P9.3), one AudioWorklet module: noise (with crackle), rain, the
 * tanpura drone and the heartbeat. The DSP lives in `../dsp/` (pure, unit-tested); these classes
 * only read parameters and fill output blocks. Bundled by Vite (`?worker&url`, ES format) and
 * loaded with `audioWorklet.addModule` (`../procedural.ts`).
 */
import { createDroneState, processDrone } from '../dsp/drone';
import { createFrogsState, processFrogs } from '../dsp/frogs';
import { createHeartbeatState, processHeartbeat, triggerBeat } from '../dsp/heartbeat';
import { createInsectsState, processInsects } from '../dsp/insects';
import type { CrackleState, NoiseColor, NoiseState } from '../dsp/noise';
import { createCrackleState, createNoiseState, nextCrackle, nextNoise } from '../dsp/noise';
import { createRainState, processRain } from '../dsp/rain';
import { createWaterState, processWater } from '../dsp/water';
import type { ProcessorMessage } from './names';
import { PROCESSORS } from './names';

// AudioWorkletGlobalScope (not in TypeScript's DOM lib).
declare const sampleRate: number;
declare function registerProcessor(name: string, processor: unknown): void;
declare class AudioWorkletProcessor {
  readonly port: MessagePort;
}

type Outputs = Float32Array[][];
type Params = Record<string, Float32Array>;
type Options = { readonly processorOptions?: Record<string, unknown> };

const option = <T>(options: Options | undefined, key: string, fallback: T): T =>
  (options?.processorOptions?.[key] as T | undefined) ?? fallback;

/** k-rate parameter value (the block's single value). */
const k = (params: Params, name: string, fallback: number): number => params[name]?.[0] ?? fallback;

/** Base: answers `dispose` by ending its `process` loop (so the processor can be collected). */
class Processor extends AudioWorkletProcessor {
  protected alive = true;
  constructor() {
    super();
    this.port.onmessage = (event: MessageEvent<ProcessorMessage>) => this.receive(event.data);
  }
  protected receive(message: ProcessorMessage): void {
    if (message.type === 'dispose') this.alive = false;
  }
}

class NoiseProcessor extends Processor {
  static get parameterDescriptors() {
    return [
      { name: 'crackle', defaultValue: 0, minValue: 0, maxValue: 4000, automationRate: 'k-rate' },
    ];
  }
  private readonly color: NoiseColor;
  private readonly states: NoiseState[];
  private readonly crackle: CrackleState;
  constructor(options?: Options) {
    super();
    const seed = option(options, 'seed', 1);
    this.color = option<NoiseColor>(options, 'color', 'pink');
    this.states = [createNoiseState(seed), createNoiseState(seed ^ 0x9e37)];
    this.crackle = createCrackleState(seed ^ 0x51, sampleRate);
  }
  process(_inputs: unknown, outputs: Outputs, params: Params): boolean {
    const out = outputs[0];
    if (!out) return this.alive;
    const crackle = k(params, 'crackle', 0);
    const first = out[0];
    if (!first) return this.alive;
    for (let i = 0; i < first.length; i++) {
      const pop = crackle > 0 ? nextCrackle(this.crackle, crackle, sampleRate) : 0;
      for (let c = 0; c < out.length; c++) {
        const channel = out[c];
        const state = this.states[c] ?? this.states[0];
        if (channel && state) channel[i] = nextNoise(state, this.color) + pop;
      }
    }
    return this.alive;
  }
}

class RainProcessor extends Processor {
  static get parameterDescriptors() {
    return [
      { name: 'intensity', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'hardness', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  private readonly state;
  constructor(options?: Options) {
    super();
    this.state = createRainState(option(options, 'seed', 1), sampleRate);
  }
  process(_inputs: unknown, outputs: Outputs, params: Params): boolean {
    const out = outputs[0];
    const l = out?.[0];
    const r = out?.[1] ?? l;
    if (!l || !r) return this.alive;
    processRain(this.state, l, r, l.length, k(params, 'intensity', 0), k(params, 'hardness', 0));
    return this.alive;
  }
}

class DroneProcessor extends Processor {
  static get parameterDescriptors() {
    return [
      { name: 'saHz', defaultValue: 110, minValue: 20, maxValue: 1000, automationRate: 'k-rate' },
      { name: 'detune', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'brightness', defaultValue: 0.5, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
    ];
  }
  private readonly state;
  constructor(options?: Options) {
    super();
    this.state = createDroneState(option(options, 'seed', 1), sampleRate);
  }
  process(_inputs: unknown, outputs: Outputs, params: Params): boolean {
    const out = outputs[0];
    const l = out?.[0];
    const r = out?.[1] ?? l;
    if (!l || !r) return this.alive;
    processDrone(
      this.state,
      l,
      r,
      l.length,
      k(params, 'saHz', 110),
      k(params, 'detune', 0),
      k(params, 'brightness', 0.5),
    );
    return this.alive;
  }
}

class HeartbeatProcessor extends Processor {
  private readonly state;
  constructor(options?: Options) {
    super();
    this.state = createHeartbeatState(option(options, 'seed', 1), sampleRate);
  }
  protected override receive(message: ProcessorMessage): void {
    if (message.type === 'beat') triggerBeat(this.state, message.kind, message.strength);
    else super.receive(message);
  }
  process(_inputs: unknown, outputs: Outputs): boolean {
    const out = outputs[0]?.[0];
    if (!out) return this.alive;
    processHeartbeat(this.state, out, out.length);
    return this.alive;
  }
}

/** A stereo bed with one k-rate `amount` (density or flow) and a pure block function. */
function bedProcessor<S>(
  create: (seed: number, sampleRate: number) => S,
  process: (state: S, l: Float32Array, r: Float32Array, frames: number, amount: number) => void,
) {
  return class extends Processor {
    static get parameterDescriptors() {
      return [
        { name: 'amount', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      ];
    }
    private readonly state: S;
    constructor(options?: Options) {
      super();
      this.state = create(option(options, 'seed', 1), sampleRate);
    }
    process(_inputs: unknown, outputs: Outputs, params: Params): boolean {
      const out = outputs[0];
      const l = out?.[0];
      const r = out?.[1] ?? l;
      if (!l || !r) return this.alive;
      process(this.state, l, r, l.length, k(params, 'amount', 0));
      return this.alive;
    }
  };
}

registerProcessor(PROCESSORS.noise, NoiseProcessor);
registerProcessor(PROCESSORS.insects, bedProcessor(createInsectsState, processInsects));
registerProcessor(PROCESSORS.frogs, bedProcessor(createFrogsState, processFrogs));
registerProcessor(PROCESSORS.water, bedProcessor(createWaterState, processWater));
registerProcessor(PROCESSORS.rain, RainProcessor);
registerProcessor(PROCESSORS.drone, DroneProcessor);
registerProcessor(PROCESSORS.heartbeat, HeartbeatProcessor);
