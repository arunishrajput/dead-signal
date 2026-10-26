import { AMBIENCE } from '@content/audio/ambience';
import type { AudioBusId } from '@content/tuning/audio';
import { AUDIO_TUNING } from '@content/tuning/audio';
import type { ProceduralSource } from '@engine/audio/procedural';
import { createDroneSource, loadProcedural } from '@engine/audio/procedural';
import type { SpatialAudio } from '@engine/audio/spatial';
import { log } from '@engine/core/log';
import type { Scheduler } from '@engine/core/scheduler';
import { exposeDebug, exposeDebugState } from '@engine/debug/ds';
import type { GameTime } from '@game/atmosphere/time';
import type { Weather } from '@game/atmosphere/weather';
import type { GameEventBus } from '@game/events';
import type { LevelEnv } from '@game/level/level-env';
import type { ScreenFx } from '@game/render/screen-fx';
import type { Vector3 } from 'three/webgpu';
import type { Ambience } from './ambience';
import { createAmbience } from './ambience';
import type { FearAudio } from './fear-audio';
import { createFearAudio } from './fear-audio';
import type { Footsteps } from './footsteps';
import { createFootsteps } from './footsteps';
import type { GameAudio } from './game-audio';
import type { SoundBank } from './sound-bank';
import { createSoundBank } from './sound-bank';
import type { SynthWorker } from './synth-worker';
import { createSynthWorker } from './synth-worker';
import type { WeatherAudio } from './weather-audio';
import { createWeatherAudio } from './weather-audio';

const audioLog = log.logger('audio');
/** Fixed seeds: the procedural layers needn't vary per world. */
const SEEDS = { weather: 101, fear: 202, drone: 303, ambience: 404, footsteps: 505 } as const;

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
};

/**
 * The scene's layers: footsteps (P9.5) at once, with the sound bank and the synth worker; then,
 * once the worklets load, the weather beds (`audio.weather`), the body under fear (`audio.fear`)
 * and the ambience (`audio.ambience`, P9.3–P9.4). Returns the stopper. Without AudioWorklet these
 * layers are skipped (a warning) and the rest of the audio still plays.
 * Debug: `__DS__.procedural.{drone(on, { saHz?, detune? }), meter('rain' | 'wind')}`,
 * `__DS__.ambience.fire(id)`, `__DS__.state().{procedural, ambience, footsteps}`.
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
  const removers: (() => void)[] = [];
  // Recorded sounds and the synth worker don't need the worklets: footsteps start at once.
  const synth: SynthWorker = createSynthWorker();
  const bank: SoundBank = createSoundBank(engine.context);
  const footsteps: Footsteps = createFootsteps({
    engine,
    bank,
    synth,
    events: deps.events,
    weather: deps.weather,
    seed: SEEDS.footsteps,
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

  loadProcedural(engine.context).then(
    () => {
      if (cancelled) return;
      loaded = true;
      const w = createWeatherAudio({
        engine,
        weather: deps.weather,
        wind: deps.env.wind,
        seed: SEEDS.weather,
      });
      const f = createFearAudio({ engine, fx: deps.screenFx, seed: SEEDS.fear });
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
          id: 'audio.ambience',
          phase: 'update',
          order: 53,
          tickHz: AMBIENCE.tickHz,
          enabled: true,
          update: (_ctx, dt) => a.update(dt, listener),
        }),
      );
    },
    (error: unknown) => audioLog.warn('procedural audio unavailable', error),
  );

  removers.push(
    exposeDebug('procedural', {
      drone: setDrone,
      meter: (layer: 'rain' | 'wind') => weatherAudio?.meter(layer) ?? null,
    }),
    exposeDebug('ambience', { fire: (id: string) => ambience?.fire(id) ?? false }),
    exposeDebugState('procedural', () => ({
      loaded,
      rain: weatherAudio?.rain ?? 0,
      wind: weatherAudio?.wind ?? 0,
      heart: fearAudio?.heart ?? 0,
      static: fearAudio?.static ?? 0,
      drone: drone !== null,
    })),
    exposeDebugState('footsteps', () => ({
      ready: footsteps.ready,
      played: footsteps.played,
      last: footsteps.last,
      sounds: { loaded: bank.loaded, failed: bank.failed },
    })),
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
    for (const remove of removers) remove();
    ambience?.dispose();
    footsteps.dispose();
    bank.dispose();
    synth.dispose();
    weatherAudio?.dispose();
    fearAudio?.dispose();
    setDrone(false);
  };
}
