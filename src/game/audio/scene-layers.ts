import { AMBIENCE } from '@content/audio/ambience';
import { MUSIC } from '@content/audio/music';
import { REVERB } from '@content/audio/reverb';
import type { MusicState, StingerId } from '@content/schemas/music.schema';
import type { ReverbSpaceId } from '@content/schemas/reverb.schema';
import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { ProceduralSource } from '@engine/audio/procedural';
import { createDroneSource, createNoiseSource, loadProcedural } from '@engine/audio/procedural';
import type { SpatialAudio } from '@engine/audio/spatial';
import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { LevelEnv } from '@game/level/level-env';
import type { ScreenFx } from '@game/render/screen-fx';
import type { SubtitlesStore } from '@game/stores/subtitles.store';
import type { Vector3 } from 'three/webgpu';
import type { Ambience } from './ambience';
import { createAmbience } from './ambience';
import type { CreatureAudio } from './creature-audio';
import { createCreatureAudio } from './creature-audio';
import type { DoorAudio } from './door-audio';
import { createDoorAudio } from './door-audio';
import type { FearAudio } from './fear-audio';
import { createFearAudio } from './fear-audio';
import type { Footsteps } from './footsteps';
import { createFootsteps } from './footsteps';
import type { GameAudio } from './game-audio';
import type { Music } from './music';
import { createMusic } from './music';
import { createOneshots } from './oneshots';
import type { GameRadio, RadioPort } from './radio';
import { createGameRadio } from './radio';
import type { ReverbZones } from './reverb-zones';
import { createReverbZones } from './reverb-zones';
import type { SoundBank } from './sound-bank';
import { createSoundBank } from './sound-bank';
import { createSoundLoopPlayer } from './sound-loops';
import type { SynthWorker } from './synth-worker';
import { createSynthWorker } from './synth-worker';
import type { PlayVoiceOptions, VoiceSystem } from './voice';
import { createVoiceSystem } from './voice';
import type { WeatherAudio } from './weather-audio';
import { createWeatherAudio } from './weather-audio';

const audioLog = log.logger('audio');
/** Fixed seeds: the procedural layers needn't vary per world. */
const SEEDS = {
  weather: 101,
  fear: 202,
  drone: 303,
  ambience: 404,
  footsteps: 505,
  reverb: 606,
  radio: 707,
  music: 808,
  doors: 909,
} as const;

export type SceneLayerDeps = {
  readonly audio: GameAudio;
  readonly spatial: SpatialAudio<AudioBusId>;
  readonly scheduler: Scheduler;
  /** The listener's position (the camera's). */
  readonly listener: Vector3;
  readonly weather: Weather;
  readonly time: GameTime;
  readonly events: GameEventBus;
  readonly screenFx: ScreenFx;
  readonly env: LevelEnv;
  /** The level's id (with its world's, it selects the reverb's enclosed volumes). */
  readonly levelId: string;
  /** Where subtitles are published (the app's store). */
  readonly subtitles: SubtitlesStore;
  /** Where the radio and the voice system go for the radio item (P11.7), once ready. */
  readonly radioPort?: RadioPort;
};

/**
 * The scene's layers: footsteps (P9.5), doors (P10.4), the reverb by zone (P9.6, `audio.reverb`)
 * and the voice system with its subtitles (P9.7, `audio.subtitles`) at once, with the sound bank
 * and the synth worker; then the radio (`audio.radio`), the music (P9.8, `audio.music`) and,
 * once the worklets load, the weather beds (`audio.weather`), the body under fear (`audio.fear`)
 * and the ambience (`audio.ambience`, P9.3–P9.4). Returns the stopper. Without AudioWorklet these
 * layers are skipped (a warning) and the rest of the audio still plays.
 * Debug: `__DS__.procedural.{drone(on, { saHz?, detune? }), meter('rain' | 'wind')}`,
 * `__DS__.ambience.fire(id)`, `__DS__.reverb.pin(space | null)`,
 * `__DS__.voice.{play(lineId, { radio?, position? }), stop(handle)}`,
 * `__DS__.radio.{on(b), signal(v), detune(kHz)}`, `__DS__.music.{pin(state | null), stinger(id),
 * scare(scareId)}`, `__DS__.state().{procedural, ambience, footsteps, doorAudio, reverb, voice,
 * radio, music}`.
 */
export function startSceneLayers(deps: SceneLayerDeps): () => void {
  const { audio, scheduler, listener } = deps;
  const { engine } = audio;
  let cancelled = false;
  let loaded = false;
  let weatherAudio: WeatherAudio | null = null;
  let fearAudio: FearAudio | null = null;
  let ambience: Ambience | null = null;
  let drone: ProceduralSource | null = null;
  let radio: GameRadio | null = null;
  let music: Music | null = null;
  let radioNoise: ProceduralSource | null = null;
  const removers: (() => void)[] = [];
  // Recorded sounds and the synth worker don't need the worklets: footsteps start at once.
  const synth: SynthWorker = createSynthWorker();
  const bank: SoundBank = createSoundBank(engine.context);
  const reverb: ReverbZones = createReverbZones({
    engine,
    synth,
    world: deps.env.world,
    ambientVolumes: deps.env.ambientVolumes,
    levelId: deps.levelId,
    seed: SEEDS.reverb,
  });
  removers.push(
    scheduler.register({
      id: 'audio.reverb',
      phase: 'update',
      order: 54,
      tickHz: REVERB.tickHz,
      enabled: true,
      update: () => reverb.update(listener),
    }),
  );
  const voice: VoiceSystem = createVoiceSystem({
    engine,
    bank,
    spatial: deps.spatial,
    radio: () => radio,
    subtitles: deps.subtitles,
  });
  removers.push(
    scheduler.register({
      id: 'audio.subtitles',
      phase: 'lateUpdate',
      tickHz: AUDIO_TUNING.voice.subtitleHz,
      enabled: true,
      update: () => voice.update(),
    }),
  );
  const footsteps: Footsteps = createFootsteps({
    engine,
    bank,
    synth,
    events: deps.events,
    weather: deps.weather,
    seed: SEEDS.footsteps,
  });
  // Doors (P10.4): their events' sounds, from where they happen.
  const doors: DoorAudio = createDoorAudio({
    spatial: deps.spatial,
    bank,
    events: deps.events,
    seed: SEEDS.doors,
  });
  // Creatures (P13.7): the lure's cry, the catch's scream.
  const creatures: CreatureAudio = createCreatureAudio({
    spatial: deps.spatial,
    bank,
    events: deps.events,
  });
  // Any recorded sound game code asks for (P14.2b: scares, creatures' calls, bells).
  const oneshots = createOneshots({
    spatial: deps.spatial,
    bank,
    synth,
    context: engine.context,
    events: deps.events,
    listener: () => {
      const l = deps.spatial.listener;
      return { x: l.x, y: l.y, z: l.z };
    },
  });

  // Loops at places the story keeps on (P16.1: a phone ringing, an engine idling).
  const loops = createSoundLoopPlayer({
    spatial: deps.spatial,
    bank,
    synth,
    context: engine.context,
    events: deps.events,
  });

  const setDrone = (on: boolean, patch?: { saHz?: number; detune?: number }): void => {
    if (!loaded) return;
    if (on && !drone) {
      drone = createDroneSource(engine.context, SEEDS.drone);
      drone.node.connect(engine.buses.music);
    } else if (!on && drone) {
      drone.dispose();
      drone = null;
    }
    if (drone && patch?.saHz !== undefined) drone.param('saHz').value = patch.saHz;
    if (drone && patch?.detune !== undefined) drone.param('detune').value = patch.detune;
  };

  /** The radio, on the worklet's crackling noise, or a looped buffer without AudioWorklet. */
  const startRadio = (noise: ProceduralSource | null): void => {
    radioNoise = noise;
    const r = createGameRadio({ engine, noise, fx: deps.screenFx });
    radio = r;
    if (deps.radioPort) deps.radioPort.current = { radio: r, voice };
    removers.push(
      scheduler.register({
        id: 'audio.radio',
        phase: 'update',
        order: 55,
        tickHz: 10,
        enabled: true,
        update: () => r.update(),
      }),
    );
  };
  loadProcedural(engine.context).then(
    () => {
      if (cancelled) return;
      loaded = true;
      startRadio(
        createNoiseSource(engine.context, { color: 'white', seed: SEEDS.radio, channels: 1 }),
      );
      const w = createWeatherAudio({
        engine,
        weather: deps.weather,
        wind: deps.env.wind,
        seed: SEEDS.weather,
      });
      const f = createFearAudio({ engine, fx: deps.screenFx, seed: SEEDS.fear });
      const m = createMusic({
        engine,
        synth,
        fx: deps.screenFx,
        events: deps.events,
        seed: SEEDS.music,
      });
      music = m;
      const a = createAmbience({
        engine,
        spatial: deps.spatial,
        weather: deps.weather,
        weatherAudio: w,
        time: deps.time,
        world: deps.env.world,
        ambientVolumes: deps.env.ambientVolumes,
        events: deps.events,
        synth,
        bank,
        reverbSend: reverb.reverb.input,
        seed: SEEDS.ambience,
      });
      weatherAudio = w;
      fearAudio = f;
      ambience = a;
      removers.push(
        scheduler.register({
          id: 'audio.weather',
          phase: 'update',
          order: 51,
          tickHz: AUDIO_TUNING.weather.tickHz,
          enabled: true,
          update: () => w.update(listener),
        }),
        scheduler.register({
          id: 'audio.fear',
          phase: 'update',
          // After the screen's fear (order 0), so a beat sounds on the frame it shows.
          order: 52,
          enabled: true,
          update: () => f.update(),
        }),
        scheduler.register({
          id: 'audio.music',
          phase: 'update',
          order: 56,
          tickHz: MUSIC.tickHz,
          enabled: true,
          update: () => m.update(),
        }),
        scheduler.register({
          id: 'audio.ambience',
          phase: 'update',
          order: 53,
          tickHz: AMBIENCE.tickHz,
          enabled: true,
          update: (_ctx, dt) => a.update(dt, listener),
        }),
      );
    },
    (error: unknown) => {
      audioLog.warn('procedural audio unavailable', error);
      if (!cancelled) startRadio(null);
    },
  );

  removers.push(
    exposeDebug('procedural', {
      drone: setDrone,
      meter: (layer: 'rain' | 'wind') => weatherAudio?.meter(layer) ?? null,
    }),
    exposeDebug('ambience', { fire: (id: string) => ambience?.fire(id) ?? false }),
    // The scares' calls (P14.3).
    deps.events.on('ambience:shot', (e) => {
      ambience?.fire(e.id);
    }),
    exposeDebugState('procedural', () => ({
      loaded,
      rain: weatherAudio?.rain ?? 0,
      wind: weatherAudio?.wind ?? 0,
      heart: fearAudio?.heart ?? 0,
      drone: drone !== null,
    })),
    exposeDebug('reverb', { pin: (space: ReverbSpaceId | null) => reverb.pin(space) }),
    exposeDebug('voice', {
      play: (lineId: string, options?: PlayVoiceOptions) => voice.playVoice(lineId, options),
      stop: (handle: number) => voice.stop(handle),
    }),
    exposeDebug('radio', {
      on: (on: boolean) => radio?.setSwitchedOn(on),
      signal: (v: number) => radio?.chain.setSignal(v),
      detune: (khz: number) => radio?.chain.setDetune(khz),
    }),
    exposeDebug('music', {
      pin: (state: MusicState | null) => music?.pin(state),
      stinger: (id: StingerId) => music?.stinger(id) ?? false,
      scare: (scareId: string) => deps.events.emit('scare:triggered', { scareId }),
    }),
    exposeDebugState('music', () =>
      music
        ? {
            state: music.state,
            pinned: music.pinned,
            stingers: music.stingers,
            ducks: { music: engine.duckLevel('music'), ambience: engine.duckLevel('ambience') },
          }
        : null,
    ),
    exposeDebugState('voice', () => ({ active: voice.active })),
    exposeDebugState('radio', () =>
      radio
        ? {
            on: radio.chain.on,
            switchedOn: radio.switchedOn,
            signal: radio.chain.signal,
            detuneKhz: radio.chain.detuneKhz,
            interference: radio.chain.interference,
          }
        : null,
    ),
    exposeDebugState('reverb', () => ({
      space: reverb.reverb.current,
      pinned: reverb.pinned,
      levels: { ...reverb.reverb.levels },
      ready: { ...reverb.reverb.ready },
    })),
    exposeDebugState('footsteps', () => ({
      ready: footsteps.ready,
      played: footsteps.played,
      last: footsteps.last,
      sounds: { loaded: bank.loaded, failed: bank.failed },
    })),
    exposeDebugState('doorAudio', () => ({
      ready: doors.ready,
      played: { ...doors.played },
      last: doors.last,
    })),
    exposeDebugState('creatureAudio', () => ({
      ready: creatures.ready,
      played: { ...creatures.played },
    })),
    exposeDebugState('oneshots', () => Object.fromEntries(oneshots.played)),
    exposeDebugState('soundLoops', () => loops.playing()),
    exposeDebugState('ambience', () =>
      ambience
        ? {
            ready: ambience.ready,
            night: ambience.night,
            weights: { ...ambience.weights },
            beds: { ...ambience.beds },
            fired: { ...ambience.fired },
            thunders: ambience.thunders,
          }
        : null,
    ),
  );

  return () => {
    cancelled = true;
    if (deps.radioPort) deps.radioPort.current = null;
    for (const remove of removers) remove();
    ambience?.dispose();
    music?.dispose();
    footsteps.dispose();
    doors.dispose();
    creatures.dispose();
    oneshots.dispose();
    loops.dispose();
    voice.dispose();
    radio?.dispose();
    radioNoise?.dispose();
    reverb.dispose();
    bank.dispose();
    synth.dispose();
    weatherAudio?.dispose();
    fearAudio?.dispose();
    setDrone(false);
  };
}
