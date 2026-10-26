import { FOG_TUNING } from '@content/tuning/fog';
import { WIND_TUNING } from '@content/tuning/wind';
import type { FogUniforms } from '@engine/render/tsl/fog';
import { createFogUniforms } from '@engine/render/tsl/fog';
import type { Wind } from '@engine/render/wind';
import { createWind } from '@engine/render/wind';
import type { Weather, WeatherUniforms } from '@game/atmosphere/weather';
import { uniform } from 'three/tsl';
import type { UniformNode } from 'three/webgpu';

/** Uniforms every open-world material shares; the weather drives them (P7). */
export type WorldUniforms = {
  /** 0 dry … 1 soaked (terrain, roads, later props): the weather's. */
  readonly wetness: UniformNode<'float', number>;
  /** The weather's uniforms (rain, fog). */
  readonly weather: WeatherUniforms;
  /** The global wind (vegetation sway; later rain and audio), ticked by `WorldWind`. */
  readonly wind: Wind;
  /** The fog (`scene.fogNode` and the sky): written by `WorldAtmosphere`, its edge by `WorldBounds`. */
  readonly fog: FogUniforms;
  /** 0 day … 1 night (the atmosphere's: 1 − its dayness), written by `WorldAtmosphere` (P7.7). */
  readonly night: UniformNode<'float', number>;
};

/** What a wet material reads (P7.5): the wetness, the rain (ripples) and the game's time. */
export type WetInputs = {
  readonly wetness: UniformNode<'float', number>;
  readonly rain: UniformNode<'float', number>;
  readonly time: UniformNode<'float', number>;
};

export function wetInputs(u: WorldUniforms): WetInputs {
  return { wetness: u.wetness, rain: u.weather.rain, time: u.wind.uniforms.time };
}

export function createWorldUniforms(weather: Weather): WorldUniforms {
  const v = weather.values;
  return {
    wetness: weather.uniforms.wetness,
    weather: weather.uniforms,
    wind: createWind(WIND_TUNING),
    fog: createFogUniforms({
      haze: v.fogDensity,
      hazeTopM: FOG_TUNING.hazeTopM,
      layer: v.fogLayer,
      layerHeightM: v.fogLayerHeightM,
      baseY: FOG_TUNING.baseY,
      breakup: FOG_TUNING.breakup,
      breakupScaleM: FOG_TUNING.breakupScaleM,
      breakupReachM: FOG_TUNING.breakupReachM,
    }),
    night: uniform(0),
  };
}
