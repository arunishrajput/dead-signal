/**
 * Convolution reverb with zones (P9.6, ARCHITECTURE §16): one `ConvolverNode` per space (room,
 * hall, forest, valley, …), each fed through its own input gain and returned at its wet level
 * into the master. Choosing a space crossfades the *inputs*: new sound goes into the new space
 * while the old one's tail rings out, as when walking through a door. Sends: chosen buses (all of
 * a bus's sound) and `input` (for single sources, e.g. far one-shots on the ambience bus).
 * A space without its impulse yet stays silent; impulses arrive with `setImpulse`.
 *
 * Only the spaces sounding are connected: a space's input is disconnected once its fade-out is
 * over. A gain eased to 0 still sends zeros Chromium doesn't treat as silence, so every convolver
 * would run all the time (P9.9b: ~20 % of a core with seven); with no input, a convolver stops
 * once its tail has passed.
 */
import type { AudioEngine } from './engine';

export type ReverbSpace = {
  /** The return level into the master (linear). */
  readonly wet: number;
};

export type Reverb<S extends string> = {
  /** Extra send (connect single sources here, at a gain of your choosing). */
  readonly input: AudioNode;
  /** The space sound now goes into. */
  readonly current: S;
  /** Each space's input level target (0–1). */
  readonly levels: Readonly<Record<S, number>>;
  /** Sends new sound to `space` over `crossfadeS`. */
  select(space: S): void;
  /** Installs a space's impulse response (stereo or mono). */
  setImpulse(space: S, impulse: AudioBuffer): void;
  readonly ready: Readonly<Record<S, boolean>>;
  dispose(): void;
};

export function createReverb<B extends string, S extends string>(
  engine: AudioEngine<B>,
  options: {
    readonly spaces: Readonly<Record<S, ReverbSpace>>;
    readonly initial: NoInfer<S>;
    /** Bus → send level (post-fader: a bus's volume setting applies to its reverb too). */
    readonly sends: Partial<Readonly<Record<B, number>>>;
    readonly crossfadeS: number;
  },
): Reverb<S> {
  const { context } = engine;
  const input = context.createGain();
  const sendGains: GainNode[] = [];
  for (const [bus, level] of Object.entries(options.sends) as [B, number | undefined][]) {
    if (level === undefined) continue;
    const send = context.createGain();
    send.gain.value = level;
    engine.buses[bus].connect(send).connect(input);
    sendGains.push(send);
  }
  const spaces = Object.keys(options.spaces) as S[]; // Object.keys loses the key type
  const levels = {} as Record<S, number>; // filled for every space below
  const ready = {} as Record<S, boolean>;
  type SpaceNodes = {
    inGain: GainNode;
    convolver: ConvolverNode;
    outGain: GainNode;
    /** Fed from `input` now (sounding, or fading out). */
    connected: boolean;
    /** Disconnects it once its fade-out is over. */
    release: ReturnType<typeof setTimeout> | null;
  };
  const nodes = new Map<S, SpaceNodes>();
  for (const space of spaces) {
    const inGain = context.createGain();
    inGain.gain.value = space === options.initial ? 1 : 0;
    const convolver = context.createConvolver();
    const outGain = context.createGain();
    outGain.gain.value = options.spaces[space].wet;
    inGain.connect(convolver).connect(outGain).connect(engine.master);
    const n: SpaceNodes = { inGain, convolver, outGain, connected: false, release: null };
    if (space === options.initial) {
      input.connect(inGain);
      n.connected = true;
    }
    nodes.set(space, n);
    levels[space] = space === options.initial ? 1 : 0;
    ready[space] = false;
  }
  let current = options.initial;
  /** After the fade (five time constants: under 1 %), the space stops being fed. */
  const releaseAfterMs = (options.crossfadeS / 3) * 5 * 1000;
  return {
    input,
    get current() {
      return current;
    },
    levels,
    ready,
    select: (space) => {
      if (space === current) return;
      current = space;
      const now = context.currentTime;
      // Three time constants ≈ 95 % of the way.
      const tau = options.crossfadeS / 3;
      for (const [s, n] of nodes) {
        const target = s === space ? 1 : 0;
        levels[s] = target;
        if (target === 1) {
          if (n.release !== null) clearTimeout(n.release);
          n.release = null;
          if (!n.connected) {
            input.connect(n.inGain);
            n.connected = true;
          }
        } else if (n.connected && n.release === null) {
          n.release = setTimeout(() => {
            n.release = null;
            if (levels[s] !== 0 || !n.connected) return;
            input.disconnect(n.inGain);
            n.connected = false;
          }, releaseAfterMs);
        }
        n.inGain.gain.setTargetAtTime(target, now, tau);
      }
    },
    setImpulse: (space, impulse) => {
      const n = nodes.get(space);
      if (!n) return;
      n.convolver.buffer = impulse;
      ready[space] = true;
    },
    dispose: () => {
      input.disconnect();
      for (const send of sendGains) send.disconnect();
      for (const n of nodes.values()) {
        if (n.release !== null) clearTimeout(n.release);
        n.inGain.disconnect();
        n.convolver.disconnect();
        n.outGain.disconnect();
      }
    },
  };
}
