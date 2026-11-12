import { MUSIC } from '@content/audio/music';
import type { MusicState, StingerId } from '@content/schemas/music.schema';
import { STINGERS } from '@content/schemas/music.schema';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { CallKind } from '@engine/audio/dsp/calls';
import type { Voice } from '@engine/audio/engine';
import type { ProceduralSource } from '@engine/audio/procedural';
import { createDroneSource } from '@engine/audio/procedural';
import type { GameEventBus } from '@game/events';
import type { ScreenFx } from '@game/render/screen-fx';
import type { GameAudioEngine } from './game-audio';
import type { SynthWorker } from './synth-worker';

const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};

/** The state the music takes on its own: dread from `onFear`, back to silence below `offFear`. */
export function autoState(fear: number, current: MusicState, d = MUSIC.dread): MusicState {
  if (current === 'dread') return fear < d.offFear ? 'silence' : 'dread';
  return fear >= d.onFear ? 'dread' : 'silence';
}

/** How far the tanpura has soured at a fear (0 in tune … 1). */
export function dreadDetune(fear: number, d = MUSIC.dread): number {
  return smooth(d.detuneFear[0], d.detuneFear[1], fear);
}

const STINGER_KINDS: Readonly<Record<StingerId, CallKind>> = {
  rise: 'stinger-rise',
  hit: 'stinger-hit',
};

export type Music = {
  readonly state: MusicState;
  /** Held by the game or debug (null: the music follows fear). */
  readonly pinned: MusicState | null;
  pin(state: MusicState | null): void;
  /** Plays a stinger now (false while it isn't rendered yet). */
  stinger(id: StingerId): boolean;
  readonly stingers: number;
  /** Follows fear (`tickHz`): the auto state and the bed's detune. */
  update(): void;
  dispose(): void;
};

/**
 * The music (P9.8, GDD §12): states crossfade over `fadeS`: silence; dread, the tanpura drone
 * worklet (made on entering, released after its fade) souring as fear rises; the lullaby on a
 * music box (rendered in the synth worker), looped. On its own it follows fear (dread from 0.35);
 * the game can pin a state. Stingers (rendered at load) answer `scare:triggered` by the content's
 * map, and the lamps dying (`director:lights-out`). All on the music bus, which voice lines duck.
 */
export function createMusic(deps: {
  readonly engine: GameAudioEngine;
  readonly synth: SynthWorker;
  readonly fx: ScreenFx;
  readonly events: GameEventBus;
  readonly seed: number;
}): Music {
  const { engine, synth, fx } = deps;
  const { context } = engine;
  const bus = engine.buses.music;
  let disposed = false;
  let state: MusicState = 'silence';
  let pinned: MusicState | null = null;
  let stingers = 0;

  const toBuffer = (samples: Float32Array): AudioBuffer => {
    const buffer = context.createBuffer(1, samples.length, context.sampleRate);
    buffer.getChannelData(0).set(samples);
    return buffer;
  };
  const renders: Partial<Record<StingerId | 'lullaby', AudioBuffer>> = {};
  const render = (key: StingerId | 'lullaby', kind: CallKind, seed: number): void => {
    void synth.render(kind, seed, context.sampleRate).then((samples) => {
      if (!disposed) renders[key] = toBuffer(samples);
    });
  };
  render('lullaby', 'lullaby', deps.seed);
  STINGERS.forEach((id, i) => {
    render(id, STINGER_KINDS[id], deps.seed + 1 + i);
  });

  // The dread bed: made on entering, released after its fade-out.
  let drone: { source: ProceduralSource; gain: GainNode } | null = null;
  let droneRelease: ReturnType<typeof setTimeout> | null = null;
  let lullaby: Voice | null = null;
  const tau = MUSIC.fadeS / 3;

  const enter = (next: MusicState): void => {
    if (next === state) return;
    const now = context.currentTime;
    // Leave the old state.
    if (state === 'dread' && drone) {
      const d = drone;
      d.gain.gain.setTargetAtTime(0, now, tau);
      droneRelease = setTimeout(() => {
        d.source.dispose();
        d.gain.disconnect();
        if (drone === d) drone = null;
      }, MUSIC.fadeS * 1000);
    }
    if (state === 'lullaby' && lullaby) {
      lullaby.stop(MUSIC.fadeS);
      lullaby = null;
    }
    state = next;
    // Enter the new one.
    if (next === 'dread') {
      if (droneRelease) clearTimeout(droneRelease);
      droneRelease = null;
      if (!drone) {
        const source = createDroneSource(context, deps.seed + 7);
        source.param('saHz').value = MUSIC.dread.saHz;
        source.param('brightness').value = MUSIC.dread.brightness;
        const gain = context.createGain();
        gain.gain.value = 0;
        source.node.connect(gain).connect(bus);
        drone = { source, gain };
      }
      drone.gain.gain.setTargetAtTime(MUSIC.dread.gain, now, tau);
    } else if (next === 'lullaby') {
      const buffer = renders.lullaby;
      if (buffer) {
        lullaby = engine.play(buffer, {
          bus: 'music',
          priority: AUDIO_TUNING.priority.stinger,
          gain: 0,
          loop: true,
        });
        lullaby?.setGain(MUSIC.lullaby.gain, MUSIC.fadeS);
      }
    }
  };

  const stinger = (id: StingerId): boolean => {
    const buffer = renders[id];
    if (!buffer) return false;
    const voice = engine.play(buffer, {
      bus: 'music',
      priority: AUDIO_TUNING.priority.stinger,
      gain: MUSIC.stingers.gain[id],
    });
    if (voice) stingers += 1;
    return voice !== null;
  };

  const removers = [
    deps.events.on('scare:triggered', (e) => {
      if (e.stinger === 'none') return;
      stinger(e.stinger ?? MUSIC.stingers.scares[e.scareId] ?? MUSIC.stingers.fallback);
    }),
    deps.events.on('director:lights-out', () => {
      stinger(MUSIC.stingers.lightsOut);
    }),
  ];

  return {
    get state() {
      return state;
    },
    get pinned() {
      return pinned;
    },
    pin: (next) => {
      pinned = next;
      if (next) enter(next);
    },
    stinger,
    get stingers() {
      return stingers;
    },
    update: () => {
      const fear = fx.values.fear;
      enter(pinned ?? autoState(fear, state));
      // A lullaby asked for before its render arrived starts once it has.
      if (state === 'lullaby' && !lullaby && renders.lullaby) {
        state = 'silence';
        enter('lullaby');
      }
      if (drone) {
        drone.source.param('detune').setTargetAtTime(dreadDetune(fear), context.currentTime, 0.5);
      }
    },
    dispose: () => {
      disposed = true;
      for (const remove of removers) remove();
      if (droneRelease) clearTimeout(droneRelease);
      drone?.source.dispose();
      drone?.gain.disconnect();
      lullaby?.stop();
    },
  };
}
