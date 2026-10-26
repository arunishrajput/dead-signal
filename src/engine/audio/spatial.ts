/**
 * Spatial audio (P9.2, ARCHITECTURE §16): the listener follows a camera, emitters are HRTF
 * panners with a distance model, and occlusion rays (a budget per frame, round-robin) drive a
 * lowpass and a gain per emitter.
 *
 * ```
 * sources ─ emitter input ─ occlusion lowpass ─ occlusion gain ─ panner (HRTF) ─ bus
 * ```
 * Positions are eased into the panners (`setTargetAtTime`) and only sent when they change, so a
 * moving source doesn't zipper and a still one costs nothing. `update` allocates nothing.
 */
import type { Matrix4 } from 'three/webgpu';
import type { AudioEngine, PlayOptions, Voice } from './engine';
import type { DistanceSettings, OcclusionTuning } from './spatial-math';
import { approach, distanceGain, occlusionFilter, occlusionRayTarget } from './spatial-math';

export type Vec3Like = { readonly x: number; readonly y: number; readonly z: number };

/** True when something solid lies between `from` and `to` (the game's physics). */
export type OcclusionTest = (from: Vec3Like, to: Vec3Like) => boolean;

export type SpatialTuning = {
  /** Panner positions and the listener ease with this time constant, s. */
  readonly positionSmoothingS: number;
  readonly occlusion: OcclusionTuning & {
    /** Rays per emitter evaluation: at the source, then to either side of it. */
    readonly raysPerEmitter: number;
    /** How far apart the side rays aim, m. */
    readonly spreadM: number;
    /** The frame's ray budget (whole emitters: evaluations = budget / raysPerEmitter). */
    readonly raysPerFrame: number;
    /** Occlusion eases toward each new reading with this time constant, s. */
    readonly smoothingS: number;
  };
};

export type EmitterOptions<B extends string> = {
  readonly bus: B;
  readonly distance: DistanceSettings;
  /** Cast occlusion rays for it (default true). */
  readonly occlude?: boolean;
  /** Default HRTF (binaural, GDD §12). */
  readonly panning?: PanningModelType;
  /** Where it starts. */
  readonly position?: Vec3Like;
  /** Also sends its panned sound here at `gain` (e.g. the reverb's input, P9.6). */
  readonly send?: { readonly node: AudioNode; readonly gain: number };
};

export type Emitter<B extends string> = {
  readonly id: number;
  /** Connect long-lived sources (synths, worklets) here. */
  readonly input: AudioNode;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  setPosition(x: number, y: number, z: number): void;
  /** Plays a buffer from here (through the engine's voice pool, ranked by this emitter's audibility). */
  play(
    buffer: AudioBuffer,
    options: Omit<PlayOptions<B>, 'bus' | 'output' | 'audibility'>,
  ): Voice | null;
  /** 0 clear … 1 fully blocked, eased. */
  readonly occlusion: number;
  /** Distance gain × occlusion gain: how loud it reaches the listener (0–1). */
  readonly audibility: number;
  readonly distanceM: number;
  /** The occlusion lowpass's cutoff now, Hz. */
  readonly cutoffHz: number;
  dispose(): void;
};

export type SpatialAudio<B extends string> = {
  createEmitter(options: EmitterOptions<B>): Emitter<B>;
  /** Per frame: the listener from `camera`, then every emitter's position and occlusion. */
  update(dtS: number, camera: { readonly matrixWorld: Matrix4 }): void;
  /** Where the listener is now (world, m). */
  readonly listener: Vec3Like;
  readonly emitterCount: number;
  /** Rays cast in the last update. */
  readonly raysLastUpdate: number;
  /** Disposes every emitter. */
  dispose(): void;
};

type EmitterImpl<B extends string> = Omit<Emitter<B>, 'x' | 'y' | 'z'> & {
  x: number;
  y: number;
  z: number;
  readonly options: EmitterOptions<B>;
  /** Positions last sent to the panner. */
  sentX: number;
  sentY: number;
  sentZ: number;
  occlusionTarget: number;
  /** Voices playing through it (their audibility follows the emitter's). */
  readonly voices: Set<Voice>;
  tick(dtS: number, nowS: number, tauS: number): void;
};

/** The listener's position and axes, read from a camera's world matrix (no allocation). */
const listenerAxes = { x: 0, y: 0, z: 0, fx: 0, fy: 0, fz: -1, ux: 0, uy: 1, uz: 0 };
const rayTarget = { x: 0, y: 0, z: 0 };
/** Smaller moves aren't sent to the panner, m. */
const MOVE_EPSILON_M = 0.005;

function setListener(listener: AudioListener, nowS: number, tauS: number): void {
  const a = listenerAxes;
  // Firefox has no AudioParams on the listener (setPosition/setOrientation only).
  if (listener.positionX) {
    listener.positionX.setTargetAtTime(a.x, nowS, tauS);
    listener.positionY.setTargetAtTime(a.y, nowS, tauS);
    listener.positionZ.setTargetAtTime(a.z, nowS, tauS);
    listener.forwardX.setTargetAtTime(a.fx, nowS, tauS);
    listener.forwardY.setTargetAtTime(a.fy, nowS, tauS);
    listener.forwardZ.setTargetAtTime(a.fz, nowS, tauS);
    listener.upX.setTargetAtTime(a.ux, nowS, tauS);
    listener.upY.setTargetAtTime(a.uy, nowS, tauS);
    listener.upZ.setTargetAtTime(a.uz, nowS, tauS);
  } else {
    listener.setPosition(a.x, a.y, a.z);
    listener.setOrientation(a.fx, a.fy, a.fz, a.ux, a.uy, a.uz);
  }
}

export function createSpatialAudio<B extends string>(
  engine: AudioEngine<B>,
  tuning: SpatialTuning,
  blocked: OcclusionTest | null,
): SpatialAudio<B> {
  const { context } = engine;
  const occ = tuning.occlusion;
  const emitters: EmitterImpl<B>[] = [];
  let nextId = 1;
  let cursor = 0;
  let raysLastUpdate = 0;
  const listener = { x: 0, y: 0, z: 0 };

  const createEmitter = (options: EmitterOptions<B>): Emitter<B> => {
    const input = context.createGain();
    const lowpass = context.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = occ.openHz;
    lowpass.Q.value = Math.SQRT1_2;
    const occlusionGain = context.createGain();
    const panner = context.createPanner();
    panner.panningModel = options.panning ?? 'HRTF';
    panner.distanceModel = options.distance.model;
    panner.refDistance = options.distance.refM;
    panner.maxDistance = options.distance.maxM;
    panner.rolloffFactor = options.distance.rolloff;
    input.connect(lowpass);
    lowpass.connect(occlusionGain);
    occlusionGain.connect(panner);
    panner.connect(engine.buses[options.bus]);
    let sendGain: GainNode | null = null;
    if (options.send) {
      sendGain = context.createGain();
      sendGain.gain.value = options.send.gain;
      panner.connect(sendGain).connect(options.send.node);
    }
    const start = options.position ?? { x: 0, y: 0, z: 0 };
    panner.positionX.value = start.x;
    panner.positionY.value = start.y;
    panner.positionZ.value = start.z;

    let disposed = false;
    let occlusion = 0;
    let audibility = 1;
    let distanceM = 0;
    let cutoffHz = occ.openHz;
    const emitter: EmitterImpl<B> = {
      id: nextId++,
      options,
      input,
      x: start.x,
      y: start.y,
      z: start.z,
      sentX: start.x,
      sentY: start.y,
      sentZ: start.z,
      occlusionTarget: 0,
      voices: new Set(),
      setPosition: (x, y, z) => {
        emitter.x = x;
        emitter.y = y;
        emitter.z = z;
      },
      play: (buffer, o) => {
        if (disposed) return null;
        let voice: Voice | null = null;
        voice = engine.play(buffer, {
          ...o,
          bus: options.bus,
          output: input,
          audibility: audibility * (o.gain ?? 1),
          onEnded: () => {
            if (voice) emitter.voices.delete(voice);
            o.onEnded?.();
          },
        });
        if (voice) emitter.voices.add(voice);
        return voice;
      },
      get occlusion() {
        return occlusion;
      },
      get audibility() {
        return audibility;
      },
      get distanceM() {
        return distanceM;
      },
      get cutoffHz() {
        return cutoffHz;
      },
      tick: (dtS, nowS, tauS) => {
        const { x, y, z } = emitter;
        if (
          Math.abs(x - emitter.sentX) > MOVE_EPSILON_M ||
          Math.abs(y - emitter.sentY) > MOVE_EPSILON_M ||
          Math.abs(z - emitter.sentZ) > MOVE_EPSILON_M
        ) {
          panner.positionX.setTargetAtTime(x, nowS, tauS);
          panner.positionY.setTargetAtTime(y, nowS, tauS);
          panner.positionZ.setTargetAtTime(z, nowS, tauS);
          emitter.sentX = x;
          emitter.sentY = y;
          emitter.sentZ = z;
        }
        distanceM = Math.hypot(x - listener.x, y - listener.y, z - listener.z);
        const before = occlusion;
        occlusion = approach(occlusion, emitter.occlusionTarget, occ.smoothingS, dtS);
        const filter = occlusionFilter(occlusion, occ);
        if (Math.abs(occlusion - before) > 1e-4 || cutoffHz !== filter.cutoffHz) {
          cutoffHz = filter.cutoffHz;
          lowpass.frequency.setTargetAtTime(filter.cutoffHz, nowS, tauS);
          occlusionGain.gain.setTargetAtTime(filter.gain, nowS, tauS);
        }
        audibility = distanceGain(options.distance, distanceM) * filter.gain;
        for (const voice of emitter.voices) voice.audibility = audibility;
      },
      dispose: () => {
        if (disposed) return;
        disposed = true;
        for (const voice of emitter.voices) voice.stop();
        emitter.voices.clear();
        const i = emitters.indexOf(emitter);
        if (i >= 0) emitters.splice(i, 1);
        input.disconnect();
        lowpass.disconnect();
        occlusionGain.disconnect();
        panner.disconnect();
        sendGain?.disconnect();
      },
    };
    emitters.push(emitter);
    return emitter;
  };

  /** Casts one emitter's rays; returns how many were cast. */
  const evaluate = (emitter: EmitterImpl<B>, test: OcclusionTest): number => {
    if (emitter.options.occlude === false) return 0;
    // Too far to matter: keep the last reading, spend nothing.
    const d = Math.hypot(emitter.x - listener.x, emitter.y - listener.y, emitter.z - listener.z);
    if (d > emitter.options.distance.maxM) return 0;
    let hits = 0;
    for (let i = 0; i < occ.raysPerEmitter; i++) {
      occlusionRayTarget(listener, emitter, i, occ.raysPerEmitter, occ.spreadM, rayTarget);
      if (test(listener, rayTarget)) hits += 1;
    }
    emitter.occlusionTarget = hits / occ.raysPerEmitter;
    return occ.raysPerEmitter;
  };

  return {
    createEmitter,
    update: (dtS, camera) => {
      const e = camera.matrixWorld.elements;
      const a = listenerAxes;
      a.x = e[12] ?? 0;
      a.y = e[13] ?? 0;
      a.z = e[14] ?? 0;
      // A camera looks down its −Z axis; its +Y is up.
      a.fx = -(e[8] ?? 0);
      a.fy = -(e[9] ?? 0);
      a.fz = -(e[10] ?? 1);
      a.ux = e[4] ?? 0;
      a.uy = e[5] ?? 1;
      a.uz = e[6] ?? 0;
      listener.x = a.x;
      listener.y = a.y;
      listener.z = a.z;
      const nowS = context.currentTime;
      const tauS = tuning.positionSmoothingS;
      setListener(context.listener, nowS, tauS);

      raysLastUpdate = 0;
      if (blocked && emitters.length > 0) {
        const budget = Math.max(1, Math.floor(occ.raysPerFrame / occ.raysPerEmitter));
        // Round-robin from where the last frame stopped, at most once round the list.
        for (let n = 0; n < emitters.length && n < budget; n++) {
          cursor = (cursor + 1) % emitters.length;
          const emitter = emitters[cursor];
          if (emitter) raysLastUpdate += evaluate(emitter, blocked);
        }
      }
      for (const emitter of emitters) emitter.tick(dtS, nowS, tauS);
    },
    listener,
    get emitterCount() {
      return emitters.length;
    },
    get raysLastUpdate() {
      return raysLastUpdate;
    },
    dispose: () => {
      for (const emitter of [...emitters]) emitter.dispose();
    },
  };
}
