import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { SpatialAudio } from '@engine/audio/spatial';
import type { GameEventBus, Vec3 } from '@game/events';
import type { SoundBank } from './sound-bank';

/** The creatures' recorded sounds (P13.7; P15's voice lines replace the lure). */
const SOUNDS = {
  /** The lure: a baby's cry from the dark ahead (GDD §8.1). */
  lure: { asset: 'sfx/chudail-lure-cry-01', gain: 0.9 },
  /** The catch: her scream, the death sequence's placeholder. */
  scream: { asset: 'sfx/chudail-scream-01', gain: 1 },
} as const;
type CreatureSound = keyof typeof SOUNDS;

export type CreatureAudio = {
  readonly played: Readonly<Record<CreatureSound, number>>;
  readonly ready: boolean;
  dispose(): void;
};

/**
 * Plays the creatures' sounds from where they happen (`creature:lured` at the cry's place,
 * `creature:caught` at the creature) on spatial one-shot emitters on the sfx bus, voice falloff.
 */
export function createCreatureAudio(deps: {
  readonly spatial: SpatialAudio<AudioBusId>;
  readonly bank: SoundBank;
  readonly events: GameEventBus;
}): CreatureAudio {
  const { spatial, bank } = deps;
  const played: Record<CreatureSound, number> = { lure: 0, scream: 0 };
  let ready = false;
  void bank.load(Object.values(SOUNDS).map((s) => s.asset)).then(() => {
    ready = true;
  });
  const play = (sound: CreatureSound, at: Vec3): void => {
    const def = SOUNDS[sound];
    const buffer = bank.get(def.asset);
    if (!buffer) return;
    const emitter = spatial.createEmitter({
      bus: 'sfx',
      distance: AUDIO_TUNING.distance.voice,
      position: at,
    });
    const voice = emitter.play(buffer, {
      priority: AUDIO_TUNING.priority.creature,
      gain: def.gain,
      onEnded: () => emitter.dispose(),
    });
    if (!voice) {
      emitter.dispose();
      return;
    }
    played[sound] += 1;
  };
  const removers = [
    deps.events.on('creature:lured', (e) => play('lure', e.pos)),
    deps.events.on('creature:caught', (e) => play('scream', e.pos)),
  ];
  return {
    played,
    get ready() {
      return ready;
    },
    dispose: () => {
      for (const remove of removers) remove();
    },
  };
}
