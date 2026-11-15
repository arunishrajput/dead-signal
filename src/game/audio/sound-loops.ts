import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { CallKind } from '@engine/audio/dsp/calls';
import type { Emitter, SpatialAudio } from '@engine/audio/spatial';
import type { GameEventBus } from '@game/events';
import type { SoundBank } from './sound-bank';
import type { SynthWorker } from './synth-worker';

/** Seed for the synthesized loops: the same phone and engine every game. */
const LOOP_SEED = 1601;
/** A loop's fade when it stops, s. */
const STOP_FADE_S = 0.25;

export type SoundLoopPlayer = {
  /** The loops sounding now (tests, debug). */
  readonly playing: () => readonly string[];
  dispose(): void;
};

type Playing = { emitter: Emitter<AudioBusId>; stop: () => void };

/**
 * Loops at places (P16.1, `sound:loop` from the story's `narrative.loops`): a recorded asset
 * (`sfx/…`, through the bank) or a synth loop (`synth:<kind>`, rendered once by the worker) on a
 * spatial emitter on the sfx bus, until its `on: false`. Starting is asynchronous (decode or
 * render), so a stop before the sound is ready cancels it.
 */
export function createSoundLoopPlayer(deps: {
  readonly spatial: SpatialAudio<AudioBusId>;
  readonly bank: SoundBank;
  readonly synth: SynthWorker;
  readonly context: BaseAudioContext;
  readonly events: GameEventBus;
}): SoundLoopPlayer {
  const { spatial, bank, synth, context } = deps;
  const playing = new Map<string, Playing>();
  const wanted = new Set<string>();
  const synthBuffers = new Map<string, Promise<AudioBuffer>>();
  let disposed = false;

  const buffer = async (sound: string): Promise<AudioBuffer | null> => {
    if (sound.startsWith('synth:')) {
      const kind = sound.slice('synth:'.length) as CallKind;
      let pending = synthBuffers.get(kind);
      if (!pending) {
        pending = synth.render(kind, LOOP_SEED, context.sampleRate).then((samples) => {
          const b = context.createBuffer(1, Math.max(1, samples.length), context.sampleRate);
          b.getChannelData(0).set(samples);
          return b;
        });
        synthBuffers.set(kind, pending);
      }
      return pending;
    }
    await bank.load([sound]);
    return bank.get(sound);
  };

  const stop = (id: string): void => {
    wanted.delete(id);
    playing.get(id)?.stop();
    playing.delete(id);
  };

  const remove = deps.events.on('sound:loop', (e) => {
    if (!e.on) {
      stop(e.id);
      return;
    }
    if (wanted.has(e.id)) return;
    wanted.add(e.id);
    void buffer(e.sound).then((b) => {
      if (!b || disposed || !wanted.has(e.id) || playing.has(e.id)) return;
      const emitter = spatial.createEmitter({
        bus: 'sfx',
        distance: AUDIO_TUNING.distance[e.falloff],
        position: e.pos,
      });
      const voice = emitter.play(b, {
        priority: AUDIO_TUNING.priority.sfx,
        gain: e.gain,
        loop: true,
        onEnded: () => emitter.dispose(),
      });
      if (!voice) {
        emitter.dispose();
        return;
      }
      playing.set(e.id, { emitter, stop: () => voice.stop(STOP_FADE_S) });
    });
  });

  return {
    playing: () => [...playing.keys()],
    dispose: () => {
      disposed = true;
      remove();
      for (const id of [...playing.keys()]) stop(id);
    },
  };
}
