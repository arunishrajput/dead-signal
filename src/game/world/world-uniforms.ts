import { WIND_TUNING } from '@content/tuning/wind';
import type { Wind } from '@engine/render/wind';
import { createWind } from '@engine/render/wind';
import type { WeatherUniforms } from '@game/atmosphere/weather';
import type { UniformNode } from 'three/webgpu';

/** Uniforms every open-world material shares; the weather drives them (P7). */
export type WorldUniforms = {
  /** 0 dry … 1 soaked (terrain, roads, later props): the weather's. */
  readonly wetness: UniformNode<'float', number>;
  /** The weather's uniforms (rain, fog). */
  readonly weather: WeatherUniforms;
  /** The global wind (vegetation sway; later rain and audio), ticked by `WorldWind`. */
  readonly wind: Wind;
};

export function createWorldUniforms(weather: WeatherUniforms): WorldUniforms {
  return { wetness: weather.wetness, weather, wind: createWind(WIND_TUNING) };
}
