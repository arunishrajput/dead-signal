import { DOOR_SOUNDS } from '@content/audio/doors';
import type { DoorSoundSet, DoorSounds } from '@content/schemas/doors.schema';
import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import { DOOR_TUNING } from '@content/tuning/doors';
import { createAudioRng, nextUnit } from '@engine/audio/dsp/noise';
import type { SpatialAudio, Vec3Like } from '@engine/audio/spatial';
import type { GameEventBus } from '@game/events';
import { pickVariant } from './footsteps';
import type { SoundBank } from './sound-bank';

export type DoorSoundId = keyof DoorSounds;

/** The asset ids of a sound set: `<sounds>-01` … `<sounds>-NN`. */
export function doorSoundIds(set: DoorSoundSet): string[] {
  return Array.from(
    { length: set.count },
    (_, i) => `${set.sounds}-${String(i + 1).padStart(2, '0')}`,
  );
}

export type DoorAudio = {
  /** Sounds played so far, per set. */
  readonly played: Readonly<Record<DoorSoundId, number>>;
  /** The last one: which recording, for which door. */
  readonly last: { readonly sound: string; readonly door: string } | null;
  /** Every recording has loaded (or failed: silence). */
  readonly ready: boolean;
  dispose(): void;
};

/**
 * Door sounds (P10.4): each `door:*` event plays its set (`content/audio/doors.ts`) from a
 * temporary spatial emitter at the event's position on the sfx bus (occluded, and into the
 * reverb with the bus's send), never the same recording twice running: `door:opened` the opening
 * (and, `DoorTuning.creakChance` of the time, a creak a moment later), `door:closed` the leaf
 * meeting its frame, `door:slammed` the close played loud and low, heard further off, and
 * `door:locked` the latch rattling. The door system sends the noise; this is only the sound.
 */
export function createDoorAudio(deps: {
  readonly spatial: SpatialAudio<AudioBusId>;
  readonly bank: SoundBank;
  readonly events: GameEventBus;
  readonly seed: number;
}): DoorAudio {
  const { spatial, bank } = deps;
  const rng = createAudioRng(deps.seed);
  const sets = Object.keys(DOOR_SOUNDS) as DoorSoundId[];
  const ids = Object.fromEntries(sets.map((s) => [s, doorSoundIds(DOOR_SOUNDS[s])])) as Record<
    DoorSoundId,
    string[]
  >;
  const lastPick: Record<DoorSoundId, number> = {
    open: -1,
    close: -1,
    slam: -1,
    locked: -1,
    creak: -1,
  };
  const played: Record<DoorSoundId, number> = { open: 0, close: 0, slam: 0, locked: 0, creak: 0 };
  let last: DoorAudio['last'] = null;
  let ready = false;
  void bank.load(sets.flatMap((s) => ids[s])).then(() => {
    ready = true;
  });

  const play = (set: DoorSoundId, door: string, at: Vec3Like, delayS = 0): void => {
    const def = DOOR_SOUNDS[set];
    const names = ids[set];
    const pick = pickVariant(rng, names.length, lastPick[set]);
    lastPick[set] = pick;
    const name = names[pick];
    const buffer = name ? bank.get(name) : null;
    if (!name || !buffer) return;
    const emitter = spatial.createEmitter({
      bus: 'sfx',
      distance: AUDIO_TUNING.distance[def.falloff],
      position: at,
    });
    const [r0, r1] = def.rate;
    const voice = emitter.play(buffer, {
      priority: AUDIO_TUNING.priority.sfx,
      gain: def.gain,
      rate: r0 + (r1 - r0) * nextUnit(rng),
      delayS,
      onEnded: () => emitter.dispose(),
    });
    if (!voice) {
      emitter.dispose();
      return;
    }
    played[set] += 1;
    last = { sound: name, door };
  };

  const removers = [
    deps.events.on('door:opened', (e) => {
      play('open', e.id, e.pos);
      if (nextUnit(rng) < DOOR_TUNING.creakChance) {
        const [d0, d1] = DOOR_SOUNDS.creak.delayS;
        play('creak', e.id, e.pos, d0 + (d1 - d0) * nextUnit(rng));
      }
    }),
    deps.events.on('door:closed', (e) => play('close', e.id, e.pos)),
    deps.events.on('door:slammed', (e) => play('slam', e.id, e.pos)),
    deps.events.on('door:locked', (e) => play('locked', e.id, e.pos)),
  ];

  return {
    played,
    get last() {
      return last;
    },
    get ready() {
      return ready;
    },
    dispose: () => {
      for (const remove of removers) remove();
    },
  };
}
