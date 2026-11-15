import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { CallKind } from '@engine/audio/dsp/calls';
import type { SpatialAudio } from '@engine/audio/spatial';
import type { GameEventBus, Vec3 } from '@game/events';
import type { SoundBank } from './sound-bank';
import type { SynthWorker } from './synth-worker';

/** Seed for synthesized one-shots asked for by name (P16.1: `synth:engine-stall`). */
const SYNTH_SEED = 1602;

export type Oneshots = {
  /** Sounds played, by asset id (tests). */
  readonly played: ReadonlyMap<string, number>;
  dispose(): void;
};

/**
 * Any recorded sound asked for by game code (P14.2b: `sound:requested`): the scares (P14.3), the
 * creatures' calls (P14.4), the bells. Played once on a spatial emitter at `pos` (or at the
 * listener when null) on the sfx bus with the asked falloff; an asset is fetched and decoded on
 * its first request (then cached by the bank), so preload the ones that must sound at once
 * (`preload`).
 */
export function createOneshots(deps: {
  readonly spatial: SpatialAudio<AudioBusId>;
  readonly bank: SoundBank;
  readonly events: GameEventBus;
  /** Where the listener is (a sound with no position plays there). */
  readonly listener: () => Vec3;
  /** Renders `synth:<kind>` sounds (P16.1); without it they're skipped. */
  readonly synth?: SynthWorker;
  readonly context?: BaseAudioContext;
}): Oneshots {
  const { spatial, bank } = deps;
  const synthBuffers = new Map<string, Promise<AudioBuffer | null>>();
  const synthBuffer = (asset: string): Promise<AudioBuffer | null> => {
    const { synth, context } = deps;
    if (!synth || !context) return Promise.resolve(null);
    let pending = synthBuffers.get(asset);
    if (!pending) {
      const kind = asset.slice('synth:'.length) as CallKind;
      pending = synth.render(kind, SYNTH_SEED, context.sampleRate).then((samples) => {
        if (samples.length === 0) return null;
        const b = context.createBuffer(1, samples.length, context.sampleRate);
        b.getChannelData(0).set(samples);
        return b;
      });
      synthBuffers.set(asset, pending);
    }
    return pending;
  };
  const played = new Map<string, number>();
  let disposed = false;
  const play = (
    asset: string,
    pos: Vec3,
    gain: number,
    falloff: Falloff,
    synthesized: AudioBuffer | null = null,
  ): void => {
    const buffer = synthesized ?? bank.get(asset);
    if (!buffer || disposed) return;
    const emitter = spatial.createEmitter({
      bus: 'sfx',
      distance: AUDIO_TUNING.distance[falloff],
      position: pos,
    });
    const voice = emitter.play(buffer, {
      priority: AUDIO_TUNING.priority.creature,
      gain,
      onEnded: () => emitter.dispose(),
    });
    if (!voice) {
      emitter.dispose();
      return;
    }
    played.set(asset, (played.get(asset) ?? 0) + 1);
  };
  const remove = deps.events.on('sound:requested', (e) => {
    const pos = e.pos ?? deps.listener();
    const gain = e.gain ?? 1;
    const falloff = e.falloff ?? 'voice';
    if (e.asset.startsWith('synth:')) {
      void synthBuffer(e.asset).then((b) => play(e.asset, pos, gain, falloff, b));
      return;
    }
    if (bank.get(e.asset)) {
      play(e.asset, pos, gain, falloff);
      return;
    }
    void bank.load([e.asset]).then(() => play(e.asset, pos, gain, falloff));
  });
  return {
    played,
    dispose: () => {
      disposed = true;
      remove();
    },
  };
}

type Falloff = 'near' | 'voice' | 'far';
