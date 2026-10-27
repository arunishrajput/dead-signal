/**
 * A minimal Web Audio test double for unit tests in Node (no `AudioContext` there). It records
 * what code schedules on params and connects, enough to test the engine's contracts; it makes
 * no sound and evaluates no automation beyond `value`. Never imported by game code.
 */

export type ParamCall = readonly [method: string, ...args: number[]];

export class FakeParam {
  value: number;
  readonly calls: ParamCall[] = [];
  constructor(value = 0) {
    this.value = value;
  }
  setValueAtTime(v: number, t: number): this {
    this.calls.push(['setValueAtTime', v, t]);
    this.value = v;
    return this;
  }
  linearRampToValueAtTime(v: number, t: number): this {
    this.calls.push(['linearRampToValueAtTime', v, t]);
    // Jumps to the target: tests read the schedule from `calls`, not intermediate values.
    this.value = v;
    return this;
  }
  exponentialRampToValueAtTime(v: number, t: number): this {
    this.calls.push(['exponentialRampToValueAtTime', v, t]);
    this.value = v;
    return this;
  }
  setTargetAtTime(v: number, t: number, tau: number): this {
    this.calls.push(['setTargetAtTime', v, t, tau]);
    this.value = v;
    return this;
  }
  cancelScheduledValues(t: number): this {
    this.calls.push(['cancelScheduledValues', t]);
    return this;
  }
  /** The last call of `method`, or undefined. */
  last(method: string): ParamCall | undefined {
    for (let i = this.calls.length - 1; i >= 0; i--) {
      const call = this.calls[i];
      if (call?.[0] === method) return call;
    }
    return undefined;
  }
}

export class FakeNode extends EventTarget {
  readonly connections: unknown[] = [];
  readonly kind: string;
  constructor(kind: string) {
    super();
    this.kind = kind;
  }
  connect<T>(target: T): T {
    this.connections.push(target);
    return target;
  }
  /** Without a target, every connection; with one, just that one. */
  disconnect(target?: unknown): void {
    if (target === undefined) {
      this.connections.length = 0;
      return;
    }
    const i = this.connections.indexOf(target);
    if (i >= 0) this.connections.splice(i, 1);
  }
  /** At the boundary to code typed against the DOM's `AudioNode` (a structural test double). */
  asNode(): AudioNode {
    return this as unknown as AudioNode;
  }
}

export class FakeGain extends FakeNode {
  readonly gain = new FakeParam(1);
  constructor() {
    super('gain');
  }
}

export class FakeCompressor extends FakeNode {
  readonly threshold = new FakeParam(-24);
  readonly knee = new FakeParam(30);
  readonly ratio = new FakeParam(12);
  readonly attack = new FakeParam(0.003);
  readonly release = new FakeParam(0.25);
  constructor() {
    super('compressor');
  }
}

export class FakeBiquad extends FakeNode {
  type = 'lowpass';
  readonly frequency = new FakeParam(350);
  readonly Q = new FakeParam(1);
  readonly gain = new FakeParam(0);
  constructor() {
    super('biquad');
  }
}

export class FakePanner extends FakeNode {
  panningModel = 'equalpower';
  distanceModel = 'inverse';
  refDistance = 1;
  maxDistance = 10000;
  rolloffFactor = 1;
  readonly positionX = new FakeParam(0);
  readonly positionY = new FakeParam(0);
  readonly positionZ = new FakeParam(0);
  constructor() {
    super('panner');
  }
}

export class FakeConvolver extends FakeNode {
  buffer: unknown = null;
  normalize = true;
  constructor() {
    super('convolver');
  }
}

export class FakeListener {
  readonly positionX = new FakeParam(0);
  readonly positionY = new FakeParam(0);
  readonly positionZ = new FakeParam(0);
  readonly forwardX = new FakeParam(0);
  readonly forwardY = new FakeParam(0);
  readonly forwardZ = new FakeParam(-1);
  readonly upX = new FakeParam(0);
  readonly upY = new FakeParam(1);
  readonly upZ = new FakeParam(0);
}

export class FakeBufferSource extends FakeNode {
  buffer: unknown = null;
  loop = false;
  readonly playbackRate = new FakeParam(1);
  readonly detune = new FakeParam(0);
  onended: (() => void) | null = null;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  constructor() {
    super('bufferSource');
  }
  start(when = 0): void {
    this.startedAt = when;
  }
  stop(when = 0): void {
    this.stoppedAt = when;
  }
  /** Test: the source reached its end (or its stop time). */
  end(): void {
    this.onended?.();
  }
}

export class FakeAnalyser extends FakeNode {
  fftSize = 2048;
  /** What `getFloatTimeDomainData` returns, repeated. */
  sample = 0;
  constructor() {
    super('analyser');
  }
  getFloatTimeDomainData(out: Float32Array): void {
    out.fill(this.sample);
  }
}

export class FakeAudioContext extends EventTarget {
  currentTime = 0;
  state: AudioContextState = 'suspended';
  readonly destination = new FakeNode('destination');
  readonly listener = new FakeListener();
  readonly sources: FakeBufferSource[] = [];
  readonly gains: FakeGain[] = [];
  readonly panners: FakePanner[] = [];
  readonly filters: FakeBiquad[] = [];
  /** Calls to resume/suspend/close, in order. */
  readonly lifecycle: string[] = [];
  /** When false, `resume()` stays pending (no user gesture yet). */
  allowResume = true;
  private pendingResume: (() => void) | null = null;

  createGain(): FakeGain {
    const node = new FakeGain();
    this.gains.push(node);
    return node;
  }
  createConvolver(): FakeConvolver {
    return new FakeConvolver();
  }
  createBiquadFilter(): FakeBiquad {
    const node = new FakeBiquad();
    this.filters.push(node);
    return node;
  }
  createPanner(): FakePanner {
    const node = new FakePanner();
    this.panners.push(node);
    return node;
  }
  createDynamicsCompressor(): FakeCompressor {
    return new FakeCompressor();
  }
  createBufferSource(): FakeBufferSource {
    const node = new FakeBufferSource();
    this.sources.push(node);
    return node;
  }
  createAnalyser(): FakeAnalyser {
    return new FakeAnalyser();
  }
  resume(): Promise<void> {
    this.lifecycle.push('resume');
    return new Promise((resolve) => {
      const run = (): void => {
        this.setState('running');
        resolve();
      };
      if (this.allowResume) run();
      else this.pendingResume = run;
    });
  }
  /** Test: a gesture arrived; a pending resume goes through. */
  grant(): void {
    this.allowResume = true;
    const run = this.pendingResume;
    this.pendingResume = null;
    run?.();
  }
  suspend(): Promise<void> {
    this.lifecycle.push('suspend');
    this.setState('suspended');
    return Promise.resolve();
  }
  close(): Promise<void> {
    this.lifecycle.push('close');
    this.setState('closed');
    return Promise.resolve();
  }
  /** Test: the context's state changes from outside (Safari's interruption). */
  setState(state: AudioContextState): void {
    if (this.state === state) return;
    this.state = state;
    this.dispatchEvent(new Event('statechange'));
  }
  /** At the boundary to code typed against the DOM's `AudioContext` (a structural test double). */
  asContext(): AudioContext {
    return this as unknown as AudioContext;
  }
}

/** A stand-in for `window` and `document` (gestures, focus, visibility). */
export function createFakeHost(): {
  readonly window: EventTarget;
  readonly document: EventTarget & { hidden: boolean };
} {
  const doc = Object.assign(new EventTarget(), { hidden: false });
  return { window: new EventTarget(), document: doc };
}
