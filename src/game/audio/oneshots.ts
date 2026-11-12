import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { SpatialAudio } from '@engine/audio/spatial';
import type { GameEventBus, Vec3 } from '@game/events';
import type { SoundBank } from './sound-bank';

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
}): Oneshots {
  const { spatial, bank } = deps;
  const played = new Map<string, number>();
  let disposed = false;
  const play = (asset: string, pos: Vec3, gain: number, falloff: Falloff): void => {
    const buffer = bank.get(asset);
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
