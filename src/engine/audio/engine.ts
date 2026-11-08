/**
 * The audio engine (ARCHITECTURE §16, P9.1): one `AudioContext`, the bus graph and the voice
 * budget. Game-agnostic: the game names the buses and passes the tuning.
 *
 * ```
 * bus faders ─ bus ducks ─ master volume ─ muffle (low-pass + gain) ─ compressor ─ limiter ─ fade
 * ─ destination
 * ```
 * - **Lifecycle:** browsers start a context suspended until a user gesture. The engine resumes it
 *   on the first gesture (and again after Safari interrupts it) whenever it should be running:
 *   not paused, the tab visible and the window focused. Going inactive ramps the fade gain to 0
 *   and only then suspends the context; coming back resumes it silent and ramps the fade up, so the
 *   output never stops or starts mid-waveform (no clicks).
 * - **Voices** are one-shot buffers through their own gain, admitted by the voice pool
 *   (`voice-pool.ts`): a stolen or stopped voice fades out over a few milliseconds.
 */
import { log } from '@engine/core/log';
import type { Level, Meter } from './meter';
import { createMeter } from './meter';
import type { PooledVoice } from './voice-pool';
import { createVoicePool } from './voice-pool';

const audioLog = log.logger('audio');

/** After the fade-out ends, wait this long before suspending (timer jitter vs the audio clock). */
const SUSPEND_MARGIN_S = 0.03;

/** Gestures that may unlock audio (the HTML spec's activation-triggering events). */
const GESTURES = ['pointerdown', 'pointerup', 'mousedown', 'keydown', 'touchend'] as const;

export type CompressorSettings = {
  readonly thresholdDb: number;
  readonly kneeDb: number;
  readonly ratio: number;
  readonly attackS: number;
  readonly releaseS: number;
};

/** Where the engine hears gestures, focus and visibility (the browser's `window`/`document`). */
export type AudioHost = {
  readonly window: EventTarget;
  readonly document: EventTarget & { readonly hidden: boolean };
};

export type AudioEngineOptions<B extends string> = {
  /** The mix buses under the master (the game's: music, ambience, sfx, voice, ui). */
  readonly buses: readonly B[];
  readonly maxVoices: number;
  /** Pause/resume and hide/show fade, s. */
  readonly fadeS: number;
  /** A stopped or stolen voice fades out over this, s. */
  readonly stopFadeS: number;
  /** Volume changes ease with this time constant, s (a dragged slider doesn't zipper). */
  readonly volumeSmoothingS: number;
  /** Covered ears (`setMuffle(1)`): the low-pass's corner and the level then. */
  readonly muffle?: { readonly cutoffHz: number; readonly gain: number };
  /** Gentle glue on the master: only loud moments (thunder, scares) reach it. */
  readonly compressor: CompressorSettings;
  /** The last stage before the fade: keeps the sum under full scale. */
  readonly limiter: CompressorSettings;
  /** Builds the context (tests pass a fake). Default: an interactive-latency `AudioContext`. */
  readonly createContext?: () => AudioContext;
  /** Default: the global `window` and `document`. */
  readonly host?: AudioHost;
};

export type PlayOptions<B extends string> = {
  readonly bus: B;
  /** Pool rank (content priorities: voice lines over footsteps over ambience one-shots). */
  readonly priority: number;
  /** Linear gain, default 1. */
  readonly gain?: number;
  /** Playback rate (pitch and speed), default 1. */
  readonly rate?: number;
  readonly loop?: boolean;
  /** Start this many seconds from now, default 0. */
  readonly delayS?: number;
  /** Instead of the bus: e.g. a spatial emitter's input, which leads to a bus itself. */
  readonly output?: AudioNode;
  /** 0–1, how loud it reaches the listener (the pool's rank); default `gain`. */
  readonly audibility?: number;
  readonly onEnded?: () => void;
};

export type Voice = PooledVoice & {
  readonly id: number;
  /** False once it ended or was stopped, stolen or refused. */
  readonly playing: boolean;
  /** Fades out over `fadeS` (default: the engine's stop fade) and ends. */
  stop(fadeS?: number): void;
  /** Ramps the voice's gain to `gain` over `rampS` (default: the stop fade). */
  setGain(gain: number, rampS?: number): void;
};

export type AudioEngineStats = {
  /** Voices admitted, stolen (a playing voice cut for a new one) and refused, since creation. */
  readonly played: number;
  readonly stolen: number;
  readonly refused: number;
};

export type AudioEngine<B extends string> = {
  readonly context: AudioContext;
  /** Each bus's input (connect sources and emitters here). */
  readonly buses: Readonly<Record<B, GainNode>>;
  /** The master's input, after the buses (effect returns, e.g. the reverb, connect here). */
  readonly master: AudioNode;
  /** The final node before the destination (meters and test taps; silent while faded out). */
  readonly output: AudioNode;
  /** Should be running now: not paused, visible and focused. */
  readonly active: boolean;
  /** Has run at least once (a gesture unlocked it). */
  readonly unlocked: boolean;
  /** `master` or a bus, linear gain 0–1, eased. */
  setVolume(target: B | 'master', gain: number): void;
  /**
   * Ducks a bus under something more important (music under a voice line): its level × `gain`
   * (1 releases it), easing with `timeConstantS`. Apart from the volume setting.
   */
  setDuck(bus: B, gain: number, timeConstantS: number): void;
  /** Each bus's duck target (1: not ducked). */
  readonly ducks: Readonly<Record<B, number>>;
  /** A bus's duck gain right now (on its way to the target). */
  duckLevel(bus: B): number;
  /**
   * Muffles everything (covered ears, GDD §7.3): 0 clear … 1 the low-pass at `muffle.cutoffHz`
   * and the level × `muffle.gain`, easing with `timeConstantS`.
   */
  setMuffle(amount: number, timeConstantS: number): void;
  readonly muffle: number;
  /** The game's pause (and menus): fades out and suspends, or resumes and fades in. */
  setPaused(paused: boolean): void;
  /** Plays a buffer once (or looped) through a pooled voice; null when the pool refused it. */
  play(buffer: AudioBuffer, options: PlayOptions<B>): Voice | null;
  /** Voices playing now. */
  readonly voiceCount: number;
  readonly stats: AudioEngineStats;
  /** Debug: RMS and peak (dBFS, −Infinity when silent) of a bus or the output, sampled now. */
  meter(target: B | 'output'): Level;
  /** Stops everything, removes listeners and closes the context. */
  dispose(): void;
};

type VoiceImpl = Voice & { finish(): void };

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

function applyCompressor(node: DynamicsCompressorNode, s: CompressorSettings): void {
  node.threshold.value = s.thresholdDb;
  node.knee.value = s.kneeDb;
  node.ratio.value = s.ratio;
  node.attack.value = s.attackS;
  node.release.value = s.releaseS;
}

/** Ramps `param` from wherever it is now to `to` over `durationS` (cancelling earlier ramps). */
export function rampParam(param: AudioParam, to: number, nowS: number, durationS: number): void {
  param.cancelScheduledValues(nowS);
  param.setValueAtTime(param.value, nowS);
  param.linearRampToValueAtTime(to, nowS + durationS);
}

/** Creates the context and graph. Throws when Web Audio is unavailable (the game runs silent). */
export function createAudioEngine<B extends string>(
  options: AudioEngineOptions<B>,
): AudioEngine<B> {
  const { fadeS, stopFadeS, volumeSmoothingS } = options;
  const context = options.createContext
    ? options.createContext()
    : new AudioContext({ latencyHint: 'interactive' });
  const host: AudioHost = options.host ?? { window, document };

  const masterVolume = context.createGain();
  const compressor = context.createDynamicsCompressor();
  applyCompressor(compressor, options.compressor);
  const limiter = context.createDynamicsCompressor();
  applyCompressor(limiter, options.limiter);
  const fade = context.createGain();
  // Silent until the first fade-in: a context that starts running makes no sound before it.
  fade.gain.value = 0;
  // Open (well above hearing) and unity until muffled.
  const muffleSettings = options.muffle ?? { cutoffHz: 500, gain: 0.45 };
  const OPEN_HZ = 20_000;
  const muffleFilter = context.createBiquadFilter();
  muffleFilter.type = 'lowpass';
  muffleFilter.frequency.value = OPEN_HZ;
  muffleFilter.Q.value = 0.5;
  const muffleGain = context.createGain();
  let muffle = 0;
  masterVolume.connect(muffleFilter).connect(muffleGain).connect(compressor);
  compressor.connect(limiter);
  limiter.connect(fade);
  fade.connect(context.destination);

  // Per bus: its fader (the volume setting), then its duck, into the master.
  const buses = {} as Record<B, GainNode>; // filled just below, one gain per bus id
  const duckNodes = {} as Record<B, GainNode>;
  const ducks = {} as Record<B, number>;
  for (const id of options.buses) {
    const gain = context.createGain();
    const duck = context.createGain();
    gain.connect(duck).connect(masterVolume);
    buses[id] = gain;
    duckNodes[id] = duck;
    ducks[id] = 1;
  }

  const pool = createVoicePool<VoiceImpl>(options.maxVoices);
  const stats = { played: 0, stolen: 0, refused: 0 };
  let nextVoiceId = 1;

  let paused = true;
  let hidden = host.document.hidden;
  let blurred = false;
  let disposed = false;
  let unlocked = context.state === 'running';
  let resuming = false;
  let suspendTimer: ReturnType<typeof setTimeout> | null = null;

  const isActive = (): boolean => !paused && !hidden && !blurred;

  const clearSuspend = (): void => {
    if (suspendTimer === null) return;
    clearTimeout(suspendTimer);
    suspendTimer = null;
  };

  const resume = (): void => {
    if (resuming || disposed) return;
    resuming = true;
    context.resume().then(
      () => {
        resuming = false;
        unlocked = true;
        apply();
      },
      (error: unknown) => {
        resuming = false;
        audioLog.debug('resume refused', error);
      },
    );
  };

  /** Brings the context and the fade in line with `isActive()`. */
  const apply = (): void => {
    if (disposed) return;
    if (isActive()) {
      clearSuspend();
      if (context.state === 'running') rampParam(fade.gain, 1, context.currentTime, fadeS);
      else resume();
      return;
    }
    // Not running (never unlocked, or already suspended): nothing is audible, nothing to fade.
    if (context.state !== 'running' || suspendTimer !== null) return;
    rampParam(fade.gain, 0, context.currentTime, fadeS);
    suspendTimer = setTimeout(
      () => {
        suspendTimer = null;
        if (disposed || isActive()) return;
        context.suspend().catch((error: unknown) => audioLog.debug('suspend failed', error));
      },
      (fadeS + SUSPEND_MARGIN_S) * 1000,
    );
  };

  const onGesture = (): void => {
    if (isActive() && context.state !== 'running') resume();
  };
  const onVisibility = (): void => {
    hidden = host.document.hidden;
    apply();
  };
  const onBlur = (): void => {
    blurred = true;
    apply();
  };
  const onFocus = (): void => {
    blurred = false;
    apply();
  };
  // Stopped from outside (Safari's interruption, the OS): drop the fade to 0 at once, so the next
  // resume fades in instead of popping back at full level.
  const onStateChange = (): void => {
    if (context.state === 'running') return;
    clearSuspend();
    fade.gain.cancelScheduledValues(context.currentTime);
    fade.gain.setValueAtTime(0, context.currentTime);
  };

  for (const type of GESTURES) host.window.addEventListener(type, onGesture, { capture: true });
  host.window.addEventListener('blur', onBlur);
  host.window.addEventListener('focus', onFocus);
  host.document.addEventListener('visibilitychange', onVisibility);
  context.addEventListener('statechange', onStateChange);

  // A context that starts running (the page already had a gesture) is suspended until wanted.
  apply();

  const meters = new Map<B | 'output', Meter>();

  const engine: AudioEngine<B> = {
    context,
    buses,
    master: masterVolume,
    output: fade,
    get active() {
      return isActive();
    },
    get unlocked() {
      return unlocked;
    },
    setVolume: (target, gain) => {
      const node = target === 'master' ? masterVolume : buses[target];
      node.gain.setTargetAtTime(clamp01(gain), context.currentTime, volumeSmoothingS);
    },
    setMuffle: (amount, timeConstantS) => {
      muffle = clamp01(amount);
      const t = context.currentTime;
      // The corner moves on a log scale (an even sweep to the ear).
      const hz = OPEN_HZ * (muffleSettings.cutoffHz / OPEN_HZ) ** muffle;
      muffleFilter.frequency.setTargetAtTime(hz, t, timeConstantS);
      muffleGain.gain.setTargetAtTime(1 + (muffleSettings.gain - 1) * muffle, t, timeConstantS);
    },
    get muffle() {
      return muffle;
    },
    setDuck: (bus, gain, timeConstantS) => {
      ducks[bus] = clamp01(gain);
      duckNodes[bus].gain.setTargetAtTime(ducks[bus], context.currentTime, timeConstantS);
    },
    ducks,
    duckLevel: (bus) => duckNodes[bus].gain.value,
    setPaused: (value) => {
      if (paused === value) return;
      paused = value;
      apply();
    },
    play: (buffer, o) => {
      const gainValue = o.gain ?? 1;
      const startS = context.currentTime + (o.delayS ?? 0);
      let playing = true;
      let stopping = false;
      const source = context.createBufferSource();
      const gain = context.createGain();
      const voice: VoiceImpl = {
        id: nextVoiceId++,
        priority: o.priority,
        audibility: o.audibility ?? clamp01(gainValue),
        startedS: startS,
        get playing() {
          return playing;
        },
        stop: (f = stopFadeS) => {
          if (!playing || stopping) return;
          stopping = true;
          pool.remove(voice);
          const now = context.currentTime;
          rampParam(gain.gain, 0, now, f);
          source.stop(Math.max(now, startS) + f);
        },
        setGain: (g, rampS = stopFadeS) => {
          if (!stopping) rampParam(gain.gain, g, context.currentTime, rampS);
        },
        finish: () => {
          if (!playing) return;
          playing = false;
          pool.remove(voice);
          source.disconnect();
          gain.disconnect();
          o.onEnded?.();
        },
      };
      const displaced = pool.admit(voice);
      if (displaced === voice) {
        stats.refused += 1;
        playing = false;
        return null;
      }
      if (displaced) {
        stats.stolen += 1;
        displaced.stop();
      }
      stats.played += 1;
      source.buffer = buffer;
      source.loop = o.loop ?? false;
      source.playbackRate.value = o.rate ?? 1;
      gain.gain.value = gainValue;
      source.connect(gain);
      gain.connect(o.output ?? buses[o.bus]);
      source.onended = voice.finish;
      source.start(startS);
      return voice;
    },
    get voiceCount() {
      return pool.size;
    },
    stats,
    meter: (target) => {
      let meter = meters.get(target);
      if (!meter) {
        meter = createMeter(context, target === 'output' ? fade : buses[target]);
        meters.set(target, meter);
      }
      return meter.read();
    },
    dispose: () => {
      if (disposed) return;
      disposed = true;
      clearSuspend();
      for (const type of GESTURES) {
        host.window.removeEventListener(type, onGesture, { capture: true });
      }
      host.window.removeEventListener('blur', onBlur);
      host.window.removeEventListener('focus', onFocus);
      host.document.removeEventListener('visibilitychange', onVisibility);
      context.removeEventListener('statechange', onStateChange);
      for (const voice of [...pool.voices]) voice.finish();
      context.close().catch((error: unknown) => audioLog.debug('close failed', error));
    },
  };
  return engine;
}
