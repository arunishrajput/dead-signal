import { AUDIO_TUNING } from '@content/tuning/audio';
import { createGate } from '@engine/audio/gate';
import type { Level, Meter } from '@engine/audio/meter';
import { createMeter } from '@engine/audio/meter';
import type { ProceduralSource } from '@engine/audio/procedural';
import { createNoiseSource, createRainSource } from '@engine/audio/procedural';
import type { Vec3Like } from '@engine/audio/spatial';
import type { Wind } from '@engine/render/wind';
import type { Weather } from '@game/atmosphere/weather';
import type { GameAudioEngine } from './game-audio';

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** The wind's share of full strength (0–1) for a strength from `Wind.at` or the weather. */
export function windLevel(strength: number, t = AUDIO_TUNING.weather.wind): number {
  return clamp01(t.floor + strength / t.fullStrength);
}

export type WeatherAudio = {
  /** The rain intensity and wind level last sent (0–1). */
  readonly rain: number;
  readonly wind: number;
  /** Rain on leaves (0) … tin (1): the ambience zones set it (P9.4). */
  setHardness(hardness: number): void;
  /** Follows the weather and, in the open world, the wind's gusts at the listener. */
  update(listener: Vec3Like): void;
  /** Debug: each layer's level into the bus. */
  meter(layer: 'rain' | 'wind'): Level;
  dispose(): void;
};

/**
 * The weather's beds (P9.3), procedural, into the ambience bus: rain from the rain worklet at the
 * weather's intensity, and wind as pink noise through a band that rises and opens with strength
 * plus a hiss of leaves in the gusts. The worklets must be loaded (`loadProcedural`).
 */
export function createWeatherAudio(deps: {
  readonly engine: GameAudioEngine;
  readonly weather: Weather;
  readonly wind: Wind | null;
  readonly seed: number;
}): WeatherAudio {
  const { engine, weather, wind } = deps;
  const { context } = engine;
  const bus = engine.buses.ambience;
  const t = AUDIO_TUNING.weather;

  const rain: ProceduralSource = createRainSource(context, deps.seed);
  const intensity = rain.param('intensity');
  const hardness = rain.param('hardness');
  hardness.value = t.rain.hardness;
  const rainGain = context.createGain();
  rainGain.gain.value = t.rain.gain;
  rain.node.connect(rainGain);
  // A dry night detaches the rain (not rendered); it eases in from 0 when the rain comes back.
  const rainGate = createGate(rainGain, bus, t.rain.smoothingS * 5);

  const air = createNoiseSource(context, { color: 'pink', seed: deps.seed + 1 });
  const body = context.createBiquadFilter();
  body.type = 'bandpass';
  body.Q.value = t.wind.bodyQ;
  body.frequency.value = t.wind.bodyLowHz;
  const bodyGain = context.createGain();
  bodyGain.gain.value = 0;
  const rustle = context.createBiquadFilter();
  rustle.type = 'highpass';
  rustle.frequency.value = t.wind.rustleHz;
  const rustleGain = context.createGain();
  rustleGain.gain.value = 0;
  air.node.connect(body).connect(bodyGain).connect(bus);
  air.node.connect(rustle).connect(rustleGain).connect(bus);

  let rainNow = 0;
  let windNow = 0;
  const meters: Partial<Record<'rain' | 'wind', Meter>> = {};
  const windOut = context.createGain();
  bodyGain.connect(windOut);
  rustleGain.connect(windOut);
  return {
    get rain() {
      return rainNow;
    },
    get wind() {
      return windNow;
    },
    setHardness: (h) => {
      hardness.setTargetAtTime(clamp01(h), context.currentTime, t.rain.smoothingS);
    },
    update: (listener) => {
      const now = context.currentTime;
      rainNow = clamp01(weather.values.rain);
      rainGate.set(rainNow);
      intensity.setTargetAtTime(rainNow, now, t.rain.smoothingS);
      const strength = wind ? wind.at(listener.x, listener.z) : weather.values.wind;
      windNow = windLevel(strength, t.wind);
      const w = t.wind;
      body.frequency.setTargetAtTime(
        w.bodyLowHz + (w.bodyHighHz - w.bodyLowHz) * windNow,
        now,
        w.smoothingS,
      );
      bodyGain.gain.setTargetAtTime(w.bodyGain * windNow ** 1.5, now, w.smoothingS);
      rustleGain.gain.setTargetAtTime(w.rustleGain * windNow ** 2, now, w.smoothingS);
    },
    meter: (layer) => {
      meters[layer] ??= createMeter(context, layer === 'rain' ? rainGain : windOut);
      return meters[layer].read();
    },
    dispose: () => {
      meters.rain?.dispose();
      meters.wind?.dispose();
      windOut.disconnect();
      rainGate.dispose();
      rain.dispose();
      air.dispose();
      rainGain.disconnect();
      body.disconnect();
      bodyGain.disconnect();
      rustle.disconnect();
      rustleGain.disconnect();
    },
  };
}
